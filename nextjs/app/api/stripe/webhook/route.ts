import { readBody } from '@/lib/http/readBody';
import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import type Stripe from 'stripe';
import { verifiedGuestUid } from '@/lib/guest-packs';
import { getStripe } from '@/lib/stripe';
import {
  assembleAndWriteEntitlement,
  markGuestMagicLinkSent,
  type FulfillmentResult,
} from '@/lib/stripe-fulfill';
import {
  CheckoutSessionIntegrityError,
  paymentIntentId,
  retrieveVerifiedCheckoutSession,
} from '@/lib/stripe-session';
import { revokeEntitlementForPayment } from '@/lib/stripe-revoke';
import { sendMagicLinkEmail } from '@/lib/auth/sendMagicLink';
import { getAppUrl } from '@/lib/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Guest buyers receive a link to verify their address and claim the pack.
// We call the shared sender directly so
// this trusted, Stripe-signature-verified path isn't subject to the route's
// shared-IP rate limit. Delivery failures throw so Stripe retries until the
// session-scoped email outbox marker has been persisted.
async function triggerGuestMagicLink(email: string, locale: 'de' | 'en', stripeSessionId: string) {
  const origin = getAppUrl();
  const continueUrl = locale === 'en' ? `${origin}/en/profile` : `${origin}/profile`;

  const result = await sendMagicLinkEmail({
    email,
    continueUrl,
    appUrl: origin,
    purchase: true,
    locale,
    idempotencyKey: `stripe-guest-magic-link/${stripeSessionId}`,
  });
  if (!result.ok) {
    throw new Error(`webhook magic-link send failed: ${result.error}`);
  }
}

async function refundDuplicateSession(
  session: Stripe.Checkout.Session,
  result: Extract<FulfillmentResult, { status: 'exists' }>
) {
  const paymentIntent = paymentIntentId(session);
  if (!paymentIntent) {
    throw new Error(`duplicate paid session has no payment intent: ${session.id}`);
  }

  await getStripe().refunds.create(
    {
      payment_intent: paymentIntent,
      reason: 'duplicate',
      metadata: {
        reason: 'duplicate_entitlement',
        checkoutSessionId: session.id,
        existingPackId: result.existingPackId,
      },
    },
    { idempotencyKey: `duplicate-entitlement-refund:${session.id}` }
  );
  Sentry.captureMessage(`Duplicate Stripe purchase refunded: ${session.id}`, 'warning');
}

// The payment behind a returned purchase: a fully refunded charge, or a dispute
// the buyer won. A partial refund and an open dispute keep the pack.
function returnedPaymentIntent(event: Stripe.Event): string | null {
  const paymentIntent = (object: { payment_intent: string | { id: string } | null }) =>
    typeof object.payment_intent === 'string'
      ? object.payment_intent
      : (object.payment_intent?.id ?? null);

  if (event.type === 'charge.refunded') {
    return event.data.object.refunded ? paymentIntent(event.data.object) : null;
  }
  if (event.type === 'charge.dispute.closed') {
    return event.data.object.status === 'lost' ? paymentIntent(event.data.object) : null;
  }
  return null;
}

export async function POST(req: Request) {
  const sig = req.headers.get('stripe-signature');
  if (!sig) return NextResponse.json({ error: 'no_signature' }, { status: 400 });

  // RAW body — must not be parsed before signature verification.
  const body = await readBody(req, 1024 * 1024);
  if (body === null) return new Response(null, { status: 413 });
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    Sentry.captureMessage('STRIPE_WEBHOOK_SECRET missing', 'error');
    return NextResponse.json({ error: 'secret_missing' }, { status: 500 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, sig, secret);
  } catch {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 400 });
  }

  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.closed') {
    const paymentIntent = returnedPaymentIntent(event);
    if (!paymentIntent) {
      return NextResponse.json({ received: true, ignored: event.type }, { status: 200 });
    }
    try {
      const result = await revokeEntitlementForPayment(paymentIntent);
      if (result === 'revoked') {
        console.log(`[stripe/webhook] entitlement revoked after ${event.type}: ${paymentIntent}`);
      }
      return NextResponse.json({ received: true, result }, { status: 200 });
    } catch (err) {
      Sentry.captureException(err, { extra: { event: event.id, paymentIntent } });
      return NextResponse.json({ error: 'revoke_failed' }, { status: 500 });
    }
  }

  if (
    event.type !== 'checkout.session.completed' &&
    event.type !== 'checkout.session.async_payment_succeeded'
  ) {
    return NextResponse.json({ received: true, ignored: event.type }, { status: 200 });
  }

  const eventSession = event.data.object as Stripe.Checkout.Session;
  let verified;
  try {
    verified = await retrieveVerifiedCheckoutSession(eventSession.id);
  } catch (err) {
    if (err instanceof CheckoutSessionIntegrityError) {
      Sentry.captureMessage(
        `Rejected Stripe Checkout session ${eventSession.id}: ${err.reason}`,
        'error'
      );
      return NextResponse.json({ received: true, rejected: 'session_integrity' }, { status: 200 });
    }
    Sentry.captureException(err, { extra: { event: event.id, sessionId: eventSession.id } });
    return NextResponse.json({ error: 'session_retrieval_failed' }, { status: 500 });
  }
  const { session, pack, mode, locale } = verified;

  // Async methods (Klarna, SEPA) fire checkout.session.completed while the
  // money hasn't cleared yet (payment_status: 'unpaid'). Fulfilling here
  // would hand out the entitlement for a payment that can still fail —
  // wait for checkout.session.async_payment_succeeded instead.
  if (session.payment_status !== 'paid') {
    return NextResponse.json({ received: true, pending: session.payment_status }, { status: 200 });
  }

  // Only verified accounts can receive an immediate grant.
  let uid = verified.uid;
  const guestEmail = session.customer_details?.email ?? null;
  if (!uid) {
    if (!guestEmail) {
      Sentry.captureMessage(`guest webhook missing email: ${event.id}`, 'error');
      return NextResponse.json({ error: 'missing_email' }, { status: 400 });
    }
    try {
      uid = await verifiedGuestUid(guestEmail);
    } catch (err) {
      Sentry.captureException(err, { extra: { event: event.id } });
      return NextResponse.json({ error: 'user_provision_failed' }, { status: 500 });
    }
  }

  try {
    const recipient = uid ? { uid } : { uid: null, pendingEmail: guestEmail! };
    const result = await assembleAndWriteEntitlement({
      ...recipient,
      packId: pack.packId,
      stripeSessionId: session.id,
    });

    if (result.status === 'refunded') return NextResponse.json({ received: true, result: result.status });

    // Same-session retries are a normal Stripe delivery pattern. A different
    // paid session for an already-covered entitlement is a real duplicate
    // charge, so refund it in full with a session-scoped idempotency key.
    if (result.status === 'exists' && result.existingStripeSessionId !== session.id) {
      await refundDuplicateSession(session, result);
      return NextResponse.json({ received: true, result: 'duplicate_refunded' }, { status: 200 });
    }

    // Retry a guest email until both Resend and the entitlement outbox marker
    // succeed. Resend's session-scoped idempotency key prevents duplicates;
    // the persisted marker also suppresses Stripe retries after its 24h key
    // retention window.
    const guestMailPending =
      result.status === 'created' ||
      (result.existingStripeSessionId === session.id && !result.guestMagicLinkSent);
    if (guestMailPending && mode === 'guest' && guestEmail) {
      await triggerGuestMagicLink(guestEmail, locale, session.id);
      await markGuestMagicLinkSent({
        ...recipient,
        packId: pack.packId,
        stripeSessionId: session.id,
      });
    }

    return NextResponse.json({ received: true, result: result.status }, { status: 200 });
  } catch (err) {
    Sentry.captureException(err, {
      extra: { event: event.id, packId: pack.packId, sessionId: session.id, mode },
    });
    return NextResponse.json(
      { error: 'fulfill_failed' },
      { status: 500 }
    );
  }
}

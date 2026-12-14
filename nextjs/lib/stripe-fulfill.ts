// Shared fulfillment logic for the Stripe webhook. Idempotent: repeated
// deliveries converge on one transaction and expose whether a different
// paid session needs to be refunded.

import { getAdminFirestore } from './firebase/admin';
import { client as sanity } from './sanity';
import { getPack } from './stripe-catalog';
import type { Entitlement } from './firebase/entitlements';
import { FieldValue, type WithFieldValue } from 'firebase-admin/firestore';
import { liveRestaurant } from './sanity-filters';
import { pendingPacks } from './guest-packs';
import type { VerifiedCheckoutSession } from './stripe-session';

type Recipient = { uid: string; pendingEmail?: never } | { uid: null; pendingEmail: string };

function destination(recipient: Recipient) {
  return recipient.uid === null
    ? pendingPacks(recipient.pendingEmail)
    : getAdminFirestore().collection('users').doc(recipient.uid).collection('entitlements');
}

// Stripe's paid status survives refunds. Read the receipt and matching pack
// together so a concurrent claim or revocation cannot mix two order states.
export async function readCheckoutFulfillment({
  session, pack, mode, uid,
}: VerifiedCheckoutSession): Promise<'processing' | 'fulfilled' | 'refunded'> {
  const db = getAdminFirestore();
  return db.runTransaction(async (tx) => {
    const receipt = await tx.get(db.collection('_guestPayments').doc(session.id));
    if (receipt.get('refunded') === true) return 'refunded';

    const owner = receipt.get('uid');
    const email = session.customer_details?.email;
    let recipient: Recipient;
    if (typeof owner === 'string' && owner && (mode === 'guest' || uid === owner)) {
      recipient = { uid: owner };
    } else if (mode === 'guest' && receipt.get('pending') === true && email) {
      recipient = { uid: null, pendingEmail: email };
    } else {
      return 'processing';
    }

    const order = await tx.get(destination(recipient).doc(pack.packId));
    if (order.get('stripeSessionId') !== session.id) return 'processing';
    if (mode === 'guest' && !order.get('guestMagicLinkSentAt')) return 'processing';
    return 'fulfilled';
  }, { readOnly: true });
}

type Args = Recipient & {
  packId: string;
  stripeSessionId: string;
};

export type FulfillmentResult =
  | { status: 'created' }
  | { status: 'refunded' }
  | {
      status: 'exists';
      existingPackId: string;
      existingStripeSessionId: string | null;
      guestMagicLinkSent: boolean;
    };

// Der Kauf-Schnappschuss: welche Karten die Kategorie in diesem Moment hielt.
// Fuer die Sichtbarkeit wird er nicht gelesen (composeAccountSurface loest
// `categorySlugs` live gegen den Katalog auf); er bleibt als Beleg dessen, was
// verkauft wurde, und steht im Beleg auf der Erfolgsseite.
async function categoryMustEatIds(slug: string): Promise<string[]> {
  const rows = await sanity.fetch<{ _id: string }[]>(
    `*[_type == "mustEat" && defined(restaurantRef._ref) && ${liveRestaurant('restaurantRef->')} && $slug in restaurantRef->categories[defined(@->_id)]->slug.current]{ _id }`,
    { slug },
    { useCdn: false, cache: 'no-store' }
  );
  return rows.map((r) => r._id);
}

export async function assembleAndWriteEntitlement({
  packId,
  stripeSessionId,
  ...recipient
}: Args): Promise<FulfillmentResult> {
  const pack = getPack(packId);
  if (!pack) throw new Error(`unknown pack: ${packId}`);

  const db = getAdminFirestore();
  // Resolve the category payload BEFORE the transaction — it's a read-only,
  // idempotent Sanity round-trip and must not run inside Firestore's
  // transaction (which only permits Firestore reads). Doing it here also
  // keeps the transaction's read→write window tiny.
  let mustEatIds: string[] = [];
  if (pack.type === 'category' && pack.slug) {
    mustEatIds = await categoryMustEatIds(pack.slug);
  }

  const doc: WithFieldValue<Entitlement> = {
    type: pack.type,
    slug: pack.slug,
    mustEatIds,
    purchasedAt: FieldValue.serverTimestamp(),
    stripeSessionId,
    source: 'stripe',
  };

  // Race-safe first-writer-wins: Stripe may deliver multiple events or two
  // paid sessions concurrently. A plain get()-then-set() leaves a window where
  // both read "not exists" and both write. The transaction makes the
  // coverage check and write atomic — exactly one session creates the doc.
  return db.runTransaction(async (tx) => {
    const receipt = db.collection('_guestPayments').doc(stripeSessionId);
    const payment = await tx.get(receipt);
    if (payment.get('refunded') === true) return { status: 'refunded' as const };
    const claimedUid = payment.get('uid');
    const packs = destination(claimedUid ? { uid: claimedUid } : recipient);
    const ref = packs.doc(packId);
    const snap = await tx.get(ref);
    if (snap.exists) {
      const existing = snap.data();
      return {
        status: 'exists' as const,
        existingPackId: packId,
        existingStripeSessionId:
          typeof existing?.stripeSessionId === 'string' ? existing.stripeSessionId : null,
        guestMagicLinkSent: Boolean(existing?.guestMagicLinkSentAt),
      };
    }

    // All Berlin already covers every category. This check must also happen
    // during fulfillment because guest Checkout cannot know the buyer's uid
    // until Stripe has collected their email.
    if (pack.type === 'category') {
      const allBerlinSnap = await tx.get(packs.doc('all-berlin'));
      if (allBerlinSnap.exists) {
        const existing = allBerlinSnap.data();
        return {
          status: 'exists' as const,
          existingPackId: 'all-berlin',
          existingStripeSessionId:
            typeof existing?.stripeSessionId === 'string' ? existing.stripeSessionId : null,
          guestMagicLinkSent: Boolean(existing?.guestMagicLinkSentAt),
        };
      }
    }

    tx.set(ref, doc);
    const owner = claimedUid ?? recipient.uid;
    tx.set(receipt, owner ? { uid: owner } : { pending: true });
    return { status: 'created' as const };
  });
}

export async function markGuestMagicLinkSent({
  packId,
  stripeSessionId,
  ...recipient
}: Args): Promise<void> {
  const db = getAdminFirestore();
  const packs = destination(recipient);
  const ref = packs.doc(packId);

  await db.runTransaction(async (tx) => {
    // A sign-in can move the order while its email is in flight.
    const payment = await tx.get(db.collection('_guestPayments').doc(stripeSessionId));
    if (payment.get('refunded') === true) return;
    const claimedUid = payment.get('uid');
    const actual = claimedUid ? destination({ uid: claimedUid }).doc(packId) : ref;
    const snap = await tx.get(actual);
    const data = snap.exists ? snap.data() : null;
    if (!data || data.stripeSessionId !== stripeSessionId) {
      throw new Error(`cannot mark guest email for unmatched entitlement: ${stripeSessionId}`);
    }
    if (data.guestMagicLinkSentAt) return;
    tx.update(actual, { guestMagicLinkSentAt: FieldValue.serverTimestamp() });
  });
}

import { headers } from 'next/headers';
import { clientIpFromXff } from '@/lib/clientIp';
import { checkRateLimit } from '@/lib/rateLimit';
import { rateLimitKey } from '@/lib/rateLimitKey';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { maskEmail } from '@/lib/maskEmail';
import { retrieveVerifiedCheckoutSession, type CheckoutMode } from '@/lib/stripe-session';
import { readCheckoutFulfillment } from '@/lib/stripe-fulfill';
import CheckoutSuccessAnalytics from './CheckoutSuccessAnalytics';
import styles from './success.module.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

interface SearchParams {
  session_id?: string;
}

type CheckoutState =
  | {
      kind: 'paid';
      transactionId: string;
      packId: string;
      packLabel: string;
      amountCents: number;
      mode: CheckoutMode;
      email: string | null;
    }
  | { kind: 'pending' | 'processing' | 'refunded'; packLabel: string }
  | { kind: 'invalid' };

interface CheckoutCopy {
  eyebrow: string;
  headline: string;
  body: string;
  packTag: string | null;
  check: string;
  backLabel: string;
  backHref: '/map' | '/packs';
}

const orderCopy = {
  de: {
    processing: {
      eyebrow: 'Kauf in Bearbeitung',
      headline: 'Einen Moment.',
      body: 'Deine Zahlung ist eingegangen. Wir prüfen noch, ob dein Pack freigeschaltet wurde.',
      check: 'Lade diese Seite später neu. Du musst nicht noch einmal bezahlen.',
    },
    refunded: {
      eyebrow: 'Zahlung erstattet',
      headline: 'Geld zurück.',
      body: 'Diese Bestellung schaltet kein weiteres Pack frei.',
      check: 'Deine anderen Käufe bleiben gültig.',
    },
  },
  en: {
    processing: {
      eyebrow: 'Purchase processing',
      headline: 'One moment.',
      body: 'We received your payment. We’re checking whether your pack has been unlocked.',
      check: 'Reload this page later. You don’t need to pay again.',
    },
    refunded: {
      eyebrow: 'Payment refunded',
      headline: 'Refund issued.',
      body: 'This order does not unlock an additional pack.',
      check: 'Your other purchases are unaffected.',
    },
  },
};

function getCheckoutCopy(locale: 'de' | 'en', checkout: CheckoutState): CheckoutCopy {
  if (checkout.kind === 'refunded' || checkout.kind === 'processing') {
    const de = locale === 'de';
    return {
      ...orderCopy[locale][checkout.kind],
      packTag: `${checkout.packLabel} ${de ? 'Pack' : 'pack'}`,
      backLabel: de ? 'Zurück zur Map' : 'Back to the map',
      backHref: '/map',
    };
  }
  if (locale === 'de') {
    if (checkout.kind === 'paid') {
      return {
        eyebrow: 'Zahlung bestätigt',
        headline: 'Pack gesichert.',
        body:
          checkout.mode === 'guest'
            ? checkout.email
              ? `Wir haben den Anmeldelink für dein Pack an ${checkout.email} geschickt.`
              : 'Wir haben dir den Anmeldelink für dein Pack per E-Mail geschickt.'
            : 'Die Karten findest du in deiner Sammlung.',
        packTag: `${checkout.packLabel} Pack`,
        check:
          checkout.mode === 'guest'
            ? 'Prüfe dein Postfach und deinen Spam-Ordner.'
            : 'Wenn die Karten noch fehlen, schau später noch einmal nach.',
        backLabel: 'Zurück zur Map',
        backHref: '/map',
      };
    }
    if (checkout.kind === 'pending') {
      return {
        eyebrow: 'Zahlung in Bearbeitung',
        headline: 'Fast geschafft.',
        body: 'Stripe verarbeitet deine Zahlung noch. Nach der Zahlungsbestätigung werden die Karten deiner Sammlung hinzugefügt.',
        packTag: `${checkout.packLabel} Pack`,
        check: 'Du kannst diese Seite später erneut laden.',
        backLabel: 'Zurück zur Map',
        backHref: '/map',
      };
    }
    return {
      eyebrow: 'Nicht bestätigt',
      headline: 'Kauf nicht gefunden.',
      body: 'Wir konnten den Zahlungsstatus für diesen Link gerade nicht bestätigen. Prüfe deine Stripe-Bestätigung oder versuche es später erneut.',
      packTag: null,
      check: 'Versuche es erneut oder öffne deine Pack-Übersicht.',
      backLabel: 'Zu den Packs',
      backHref: '/packs',
    };
  }

  if (checkout.kind === 'paid') {
    return {
      eyebrow: 'Payment confirmed',
      headline: 'Pack secured.',
      body:
        checkout.mode === 'guest'
          ? checkout.email
            ? `We sent the sign-in link for your pack to ${checkout.email}.`
            : 'We emailed you the sign-in link for your pack.'
          : 'The cards are in your collection.',
      packTag: `${checkout.packLabel} pack`,
      check:
        checkout.mode === 'guest'
          ? 'Check your inbox and spam folder.'
          : 'If the cards are not there yet, check again later.',
      backLabel: 'Back to the map',
      backHref: '/map',
    };
  }
  if (checkout.kind === 'pending') {
    return {
      eyebrow: 'Payment processing',
      headline: 'Almost there.',
      body: 'Stripe is still processing your payment. The cards will be added to your collection after your payment is confirmed.',
      packTag: `${checkout.packLabel} pack`,
      check: 'You can reload this page later.',
      backLabel: 'Back to the map',
      backHref: '/map',
    };
  }
  return {
    eyebrow: 'Not confirmed',
    headline: 'Purchase not found.',
    body: 'We could not confirm the payment status for this link. Check your Stripe confirmation or try again later.',
    packTag: null,
    check: 'Try again or open the packs overview.',
    backLabel: 'View packs',
    backHref: '/packs',
  };
}

export default async function CheckoutSuccessPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale: rawLocale } = await params;
  const locale = rawLocale === 'en' ? 'en' : 'de';
  setRequestLocale(rawLocale);

  const { session_id } = await searchParams;

  // Nothing displayed or tracked comes from query parameters except the
  // opaque session identifier. Pack, amount and mode are accepted only after
  // the server has bound the Stripe session to the catalog and exact Price.
  let checkout: CheckoutState = { kind: 'invalid' };
  if (typeof session_id === 'string' && /^cs_(live|test)_[A-Za-z0-9]{16,200}$/.test(session_id)) {
    const h = await headers();
    const ip = clientIpFromXff(h.get('x-forwarded-for'), h.get('x-real-ip')) ?? 'unknown';
    const allowed = await checkRateLimit(rateLimitKey('checkout-result:ip', ip), 30, 60_000);
    if (allowed) {
      try {
        const verified = await retrieveVerifiedCheckoutSession(session_id);
        const { session, pack, mode } = verified;
        const status = session.payment_status === 'paid'
          ? await readCheckoutFulfillment(verified).catch(() => 'processing' as const)
          : 'pending';
        if (status === 'fulfilled') {
          checkout = {
            kind: 'paid',
            transactionId: session.id,
            packId: pack.packId,
            packLabel: pack.displayName,
            amountCents: session.amount_total!,
            mode,
            email:
              mode === 'guest' && session.customer_details?.email
                ? maskEmail(session.customer_details.email)
                : null,
          };
        } else {
          checkout = { kind: status, packLabel: pack.displayName };
        }
      } catch {
        checkout = { kind: 'invalid' };
      }
    }
  }

  const t = getCheckoutCopy(locale, checkout);

  return (
    <main className={styles.page}>
      {checkout.kind === 'paid' && (
        <CheckoutSuccessAnalytics
          transactionId={checkout.transactionId}
          packId={checkout.packId}
          packName={checkout.packLabel}
          amountCents={checkout.amountCents}
        />
      )}
      <div className={styles.card}>
        <span className={styles.eyebrow}>{t.eyebrow}</span>
        <h1 className={styles.h1}>{t.headline}</h1>
        {t.packTag && <span className={styles.packTag}>{t.packTag}</span>}
        <p className={styles.body}>{t.body}</p>
        <p className={styles.check}>{t.check}</p>
        <Link href={t.backHref} className={`et-btn ${styles.cta}`}>
          {t.backLabel}
        </Link>
      </div>
    </main>
  );
}

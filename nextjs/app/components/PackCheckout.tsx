import PackBuyButton from '@/app/[locale]/pack/[slug]/PackBuyButton';
import type { PackDef } from '@/lib/stripe-catalog';
import PackPrice from './PackPrice';
import { PaymentMarks, PAYMENT_MARK_NAMES } from './PaymentMarks';
import styles from './PackCheckout.module.css';

const copy = {
  de: {
    pack: 'Pack kaufen',
    bundle: 'All Berlin kaufen',
    pending: 'Weiter zu Stripe …',
    owned: 'Zur Map',
    error: 'Da ging was schief. Versuch es nochmal.',
    payment: 'Zahlungsarten',
    trust: 'Sicher bezahlen via Stripe',
  },
  en: {
    pack: 'Buy pack',
    bundle: 'Buy All Berlin',
    pending: 'Going to Stripe …',
    owned: 'Open map',
    error: 'Something went wrong. Please try again.',
    payment: 'Payment methods',
    trust: 'Secure checkout via Stripe',
  },
} as const;

export default function PackCheckout({ pack, locale }: { pack: PackDef; locale: 'de' | 'en' }) {
  const t = copy[locale];
  const bundle = pack.type === 'all-berlin';

  return (
    <div className={styles.checkout}>
      <PackBuyButton
        price={<PackPrice amountCents={pack.amountCents} locale={locale} />}
        paymentMarks={
          <PaymentMarks
            height={24}
            label={`${bundle ? t.trust : t.payment}: ${PAYMENT_MARK_NAMES.join(', ')}`}
            className={styles.payment}
          />
        }
        className={styles.button}
        packId={pack.packId}
        packName={pack.displayName}
        amountCents={pack.amountCents}
        locale={locale}
        label={bundle ? t.bundle : t.pack}
        pendingLabel={t.pending}
        ownedLabel={t.owned}
        ownedHref="/map"
        errorLabel={t.error}
      />
    </div>
  );
}

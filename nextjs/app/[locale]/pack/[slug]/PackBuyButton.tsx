'use client';
import { useCallback, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { usePackOwnership } from '@/app/components/PackOwnership';
import { useAuth, useLoginModal } from '@/lib/auth';
import { trackEvent } from '@/lib/analytics';
import styles from './PackDetail.module.css';

interface Props {
  packId: string;
  packName: string;
  amountCents: number;
  locale: 'de' | 'en';
  label: string;
  pendingLabel: string;
  ownedLabel: string;
  ownedHref: string;
  errorLabel: string;
  className?: string;
}

// Kicks off Stripe Hosted Checkout for a single pack. Signed-in users send
// their ID token (already-owned check + customer_email prefill); guests go
// through Stripe's email-collection flow. The route returns { url } and we
// hand the browser off to it.
export default function PackBuyButton({
  packId,
  packName,
  amountCents,
  locale,
  label,
  pendingLabel,
  ownedLabel,
  ownedHref,
  errorLabel,
  className,
}: Props) {
  const { user } = useAuth();
  const { open: openLogin } = useLoginModal();
  const { owned, coverage, failed } = usePackOwnership();
  const counts = coverage?.[packId];
  const de = locale === 'de';
  const waiting = owned === null || !counts;
  const summary = counts && (
    <p aria-live="polite">
      {counts.total} {de ? counts.total === 1 ? 'Karte' : 'Karten' : counts.total === 1 ? 'card' : 'cards'}
      {' · '}
      {user
        ? counts.additional + (de ? ' neu für dich' : ' new for you')
        : (counts.total - counts.additional) + (de ? ' frei sichtbar' : ' free to view')}
    </p>
  );
  const alreadyOwned = owned?.has(packId) || owned?.has('all-berlin');
  const [conflictUid, setConflictUid] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'pending' | 'owned' | 'error'>('idle');

  useEffect(() => {
    trackEvent('view_item', {
      item_id: packId,
      item_name: packName,
      currency: 'EUR',
      value: amountCents / 100,
    });
  }, [packId, packName, amountCents]);

  const onBuy = useCallback(async () => {
    if (state === 'pending') return;
    trackEvent('begin_checkout', {
      item_id: packId,
      item_name: packName,
      currency: 'EUR',
      value: amountCents / 100,
      checkout_mode: user ? 'authenticated' : 'guest',
    });
    setState('pending');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;

      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({ packId, locale, expectedAdditional: counts?.additional }),
      });

      if (res.status === 409) {
        const conflict = await res.json();
        if (!['already_owned', 'nothing_new'].includes(conflict.error)) {
          setState('error');
          return;
        }
        trackEvent('checkout_already_owned', { item_id: packId });
        setConflictUid(user?.uid ?? null);
        setState('owned');
        return;
      }
      if (!res.ok) {
        trackEvent('checkout_error', { item_id: packId, status: res.status });
        setState('error');
        return;
      }
      const data = (await res.json()) as { url?: string };
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setState('error');
    } catch {
      trackEvent('checkout_error', { item_id: packId, status: 'network' });
      setState('error');
    }
  }, [user, packId, packName, amountCents, locale, state, counts]);

  if (counts?.additional === 0 || alreadyOwned || (state === 'owned' && conflictUid === (user?.uid ?? null))) {
    return (
      <>
        <p>{de ? 'Alle aktuellen Karten sind für dich offen.' : 'You have every current card in this pack.'}</p>
        <Link className={className ? `et-btn et-btn-lg ${className}` : 'et-btn et-btn-lg'} href={ownedHref}>
          {ownedLabel}
        </Link>
      </>
    );
  }

  return (
    <>
      {summary}
      {!user && counts && (
        <button type="button" className="et-btn et-btn-sm et-btn-paper" onClick={() => openLogin()}>
          {de ? 'Anmelden und Karten vergleichen' : 'Sign in to check overlap'}
        </button>
      )}
      <button
        type="button"
        className={className ? `et-btn et-btn-lg ${className}` : 'et-btn et-btn-lg'}
        onClick={onBuy}
        disabled={state === 'pending' || waiting}
        aria-busy={state === 'pending' || waiting}
      >
        {state === 'pending' ? pendingLabel : label}
      </button>
      {(failed || state === 'error') && (
        <p role="alert" className={styles.ctaError}>
          {errorLabel}{' '}
          <button type="button" className="et-btn et-btn-sm" onClick={() => window.location.reload()}>
            {de ? 'Neu laden' : 'Reload'}
          </button>
        </p>
      )}
    </>
  );
}

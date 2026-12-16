'use client';

import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { useLocale } from 'next-intl';
import { useDialogFocus } from '@/lib/useDialogFocus';
import { useDialogViewport } from '@/lib/useDialogViewport';
import type { EmailLinkState } from './EmailLinkSignIn';
import styles from './Welcome.module.css';

import LoginModalBarLock from './LoginModalBarLock';
import WelcomeHeader from './WelcomeHeader';

const copy = {
  de: {
    label: 'Anmeldung bei Eat This',
    close: 'Schließen',
    as: 'Anmelden als',
    cardNote: 'Deine Karte ist im Pack dabei.',
    cta: 'Anmeldung bestätigen',
    busy: 'Anmelden …',
    emailTitle: 'Fast drin',
    emailBody:
      'Du hast den Link in einem anderen Browser geöffnet. Bestätige kurz die E-Mail-Adresse, an die er geschickt wurde.',
    emailLabel: 'Deine E-Mail-Adresse',
    emailPlaceholder: 'deine@email.com',
    emailInvalid: 'Bitte gib eine gültige E-Mail-Adresse ein.',
    error: 'Etwas ist schiefgelaufen. Versuch es nochmal.',
    expiredTitle: 'Der Link ist ungültig.',
    retry: 'Zur Anmeldung',
    expiredBody: 'Er ist abgelaufen oder wurde schon benutzt. Fordere einen neuen Link an.',
    packAlt: 'Eat This Starter Pack',
  },
  en: {
    label: 'Sign in to Eat This',
    close: 'Close',
    as: 'Signing in as',
    cardNote: 'Your card is in the pack.',
    cta: 'Confirm sign-in',
    busy: 'Signing in …',
    emailTitle: 'Almost in',
    emailBody:
      'You opened the link in a different browser. Just confirm the email address it was sent to.',
    emailLabel: 'Your email address',
    emailPlaceholder: 'your@email.com',
    emailInvalid: 'Please enter a valid email address.',
    error: 'Something went wrong. Please try again.',
    expiredTitle: 'This link is invalid.',
    retry: 'Back to sign in',
    expiredBody: 'It has expired or has already been used. Request a new link.',
    packAlt: 'Eat This Starter Pack',
  },
} as const;

const EMAIL_FORM = 'email-link-sign-in';

interface Props {
  state: EmailLinkState;
  setState: Dispatch<SetStateAction<EmailLinkState | null>>;
  claimingCard: boolean;
  signIn: (email: string) => Promise<void>;
  close: () => void;
  retry: () => void;
}

export default function EmailLinkSignInPanel({
  state,
  setState,
  claimingCard,
  signIn,
  close,
  retry,
}: Props) {
  const locale = useLocale();
  const t = copy[locale === 'en' ? 'en' : 'de'];
  const panelRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  useDialogViewport(overlayRef);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  useDialogFocus(true, panelRef, triggerRef);
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, [state.kind]);

  const codeOf = (err: unknown) => (err as { code?: string } | null)?.code ?? '';
  const spent = (code: string) =>
    code === 'auth/invalid-action-code' || code === 'auth/expired-action-code';

  let content: React.ReactNode;
  let primary: React.ReactNode;

  if (state.kind === 'confirm') {
    const confirm = async () => {
      if (state.busy) return;
      setState({ ...state, busy: true, error: false });
      try {
        await signIn(state.email);
      } catch (err) {
        console.warn('[email-link] signInWithEmailLink failed:', err);
        /* Verbraucht oder abgelaufen — der häufige Fall, und dann hilft
           nur ein neuer Link. Alles andere (Netz) darf man nochmal drücken. */
        const code = codeOf(err);
        if (code === 'auth/invalid-email') {
          // Another requested link may have replaced the remembered address.
          // Let the reader correct it; never take the replacement from the URL.
          try {
            localStorage.removeItem('emailForSignIn');
          } catch {}
          setState({ kind: 'needs-email', email: '', busy: false, error: null });
        } else {
          setState(spent(code) ? { kind: 'expired' } : { ...state, busy: false, error: true });
        }
      }
    };
    content = (
      <>
        <p>{t.as}</p>
        <strong>{state.email}</strong>
        {claimingCard && <p>{t.cardNote}</p>}
        {state.error && <p role="alert">{t.error}</p>}
      </>
    );
    primary = (
      <button type="button" className="et-btn et-btn-lg" disabled={state.busy} onClick={confirm}>
        {state.busy ? t.busy : t.cta}
      </button>
    );
  } else if (state.kind === 'needs-email') {
    const submit = async (event: React.FormEvent) => {
      event.preventDefault();
      const email = state.email.trim();
      if (!email || state.busy) return;
      setState({ ...state, busy: true, error: null });
      try {
        await signIn(email);
      } catch (err) {
        const code = codeOf(err);
        if (spent(code)) return setState({ kind: 'expired' });
        setState({
          ...state,
          busy: false,
          error: code === 'auth/invalid-email' ? 'invalid' : 'generic',
        });
      }
    };
    content = (
      <form id={EMAIL_FORM} className={styles.emailCopy} onSubmit={submit}>
        <p>{t.emailBody}</p>
        <label className={styles.field}>
          {t.emailLabel}
          <input
            id="email-link-address"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder={t.emailPlaceholder}
            value={state.email}
            onChange={(event) => setState({ ...state, email: event.target.value })}
            required
          />
        </label>
        {state.error && <p role="alert">{state.error === 'invalid' ? t.emailInvalid : t.error}</p>}
      </form>
    );
    primary = (
      <button
        type="submit"
        form={EMAIL_FORM}
        className="et-btn et-btn-lg"
        disabled={state.busy || !state.email.trim()}
      >
        {state.busy ? t.busy : t.cta}
      </button>
    );
  } else {
    content = <p>{t.expiredBody}</p>;
    primary = (
      <button type="button" className="et-btn et-btn-lg" onClick={retry}>
        {t.retry}
      </button>
    );
  }

  return createPortal(
    <div
      ref={overlayRef}
      className={`homeV2 ${styles.layer}`}
      style={{ zIndex: 'var(--et-z-email-link)' }}
    >
      <LoginModalBarLock />
      <div
        ref={panelRef}
        className={styles.frame}
        data-email-login=""
        role="dialog"
        aria-modal="true"
        aria-label={t.label}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }}
      >
        <WelcomeHeader action={t.close} onClose={close} />
        <div className={styles.email} data-expired={state.kind === 'expired' ? '' : undefined}>
          <h2 className={styles.title} key={state.kind} ref={titleRef} tabIndex={-1}>
            {state.kind === 'expired' ? t.expiredTitle : t.emailTitle + '.'}
          </h2>
          {state.kind !== 'expired' && (
            <div className={styles.emailArt}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/pics/home/starter-pack-front.webp?v=20261030" alt={t.packAlt} />
            </div>
          )}
          <div className={styles.emailCopy}>
            {content}
            {primary}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

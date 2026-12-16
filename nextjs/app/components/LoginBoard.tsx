'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Image from '@/app/components/SiteImage';
import { useLocale, useTranslations } from 'next-intl';
import { useGoogleSignIn, useMagicLink } from '@/lib/auth';
import { isEmailish } from '@/lib/auth/emailShape';
import { buildLoginContinueUrl, type LoginIntent } from '@/lib/auth/loginContinueUrl';
import { routing } from '@/i18n/routing';
import { GoogleMark } from './GoogleMark';
import styles from './LoginBoard.module.css';

const PACK_ART = '/pics/home/starter-pack-front.webp?v=20261030';
/* Ueber den Optimierer, nicht als rohes `img`: die Tafel steht auf jeder
   Startseite, und das Original wiegt 146 KB fuer eine 160–400 px hohe Tuete. */
const PACK_WIDTH = 945;
const PACK_HEIGHT = 1491;
const PACK_SIZES = '(max-width: 820px) 160px, 260px';

interface LoginBoardProps {
  /** Die Szene neben dem Formular (LoginSceneArt). */
  art: ReactNode;
  editorial?: boolean;
  firstPack?: boolean;
  title: string;
  lead?: string | null;
  accountNote?: string;
  /** Was der Magic-Link durch den Posteingang tragen soll (Herz, Karte). */
  intent?: LoginIntent | null;
  /**
   * Wann Firebases Popup-Helfer fuer Google vorlaedt (googlePopupWarmup.ts):
   * 'mount' im Modal, denn wer es oeffnet, will sich anmelden, und ohne Vorlauf
   * frisst der Popup-Blocker den ersten Klick. 'intent' auf den Tafeln der
   * Seiten: Google Sign-In laedt nur, wenn es genutzt wird, also erst, wenn die
   * Hand zum Knopf geht.
   */
  googleWarmup: 'mount' | 'intent';
}

/**
 * Die Anmeldung: ein Aufbau für alle Stellen, an denen sie steht: das Modal
 * (LoginPanel) und die Starter-Pack-Tafel auf der Startseite. Texte zum Anlass
 * erklären den Einstieg. Das Formular und der Ablauf nach dem Absenden sind
 * an beiden Stellen gleich.
 *
 * Die Szene bleibt stehen,
 * wenn die Mail raus ist: Das, worauf man wartet, verschwindet nicht.
 *
 * „Anmelden" steht nur auf dem Knopf, nie als Überschrift. Der Titel sagt, was
 * man bekommt; der Knopf, was man tut.
 */
export interface LoginControls {
  mail: ReturnType<typeof useMagicLink>;
  google: ReturnType<typeof useGoogleSignIn>;
  openInbox?: () => void;
}

export default function LoginBoard(props: LoginBoardProps) {
  const mail = useMagicLink();
  const google = useGoogleSignIn(props.intent?.starterMustEatId);
  return <LoginForm {...props} mail={mail} google={google} />;
}

export function LoginForm({
  mail,
  google,
  openInbox,
  art,
  editorial = false,
  firstPack = false,
  title,
  lead,
  accountNote,
  intent = null,
  googleWarmup,
}: LoginBoardProps & LoginControls) {
  const t = useTranslations('modals.login');
  const tRoot = useTranslations();
  const locale = useLocale();
  const { sendLink, state, errorMessage, reset } = mail;
  /* Phasen, Abbruch-Zeile und Ereignisse des Google-Knopfs: lib/auth/useGoogleSignIn.ts. */

  const { prepare: prepareGoogle } = google;
  useEffect(() => {
    if (googleWarmup === 'mount') prepareGoogle();
  }, [googleWarmup, prepareGoogle]);
  const warmOnIntent = googleWarmup === 'intent' ? prepareGoogle : undefined;

  /* Der Link fuehrt dorthin zurueck, wo die Anmeldung angefangen hat — nicht
     auf die Startseite. Wird erst beim Absenden gelesen, damit `window` nicht
     beim Rendern gebraucht wird. */
  const continueUrl = useCallback(() => buildLoginContinueUrl(window.location, intent), [intent]);

  const emailId = useId();
  const feedbackId = `${emailId}-feedback`;
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState('');

  const sent = state === 'sent';
  const sentHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sent) sentHeading.current?.focus({ preventScroll: true });
  }, [sent]);
  const googleNote = google.noteKey ? tRoot(google.noteKey) : '';
  const feedback = invalid || (state === 'error' ? errorMessage : '') || googleNote;
  // Ein selbst zugeklicktes Google-Fenster ist eine Entscheidung, kein Fehler.
  const quiet = feedback === googleNote && google.note === 'cancelled';

  const submit = () => {
    if (state === 'sending') return;
    const trimmed = email.trim();
    const shape = isEmailish(trimmed);
    if (shape !== 'ok') {
      setInvalid(t(shape === 'empty' ? 'emptyEmail' : 'invalidEmail'));
      return;
    }
    setInvalid('');
    void sendLink(trimmed, continueUrl());
  };

  const agbHref = locale === routing.defaultLocale ? '/agb' : `/${locale}/agb`;
  const dsHref = locale === routing.defaultLocale ? '/datenschutz' : `/${locale}/datenschutz`;

  return (
    <div
      className={`${styles.board} ${editorial ? styles.editorial : ''} `}
      data-sent={sent ? '' : undefined}
    >
      {firstPack && !lead ? (
        <figure className={styles.packIntro}>
          {art}
          {!sent && <figcaption className={styles.lead}>{t('firstPackCaption')}</figcaption>}
        </figure>
      ) : (
        art
      )}

      <div className={styles.side}>
        {sent ? (
          <section className={styles.sent} aria-live="polite">
            <h2 className={styles.title} ref={sentHeading} tabIndex={-1}>
              {t('sentH1')}
            </h2>

            <div className={styles.toBlock}>
              <span className={styles.toLabel}>{t('sentToLabel')}</span>
              <span className={styles.toValue}>{email.trim()}</span>
            </div>

            <p className={styles.sub}>{t('sentSub')}</p>
            <p className={styles.spam}>{t('spamHint')}</p>

            <div className={styles.actions}>
              {openInbox && (
                <button type="button" className="et-btn et-btn-alt" onClick={openInbox}>
                  {locale === 'en' ? 'Open demo email' : 'Demo-Mail öffnen'}
                </button>
              )}
              <button
                type="button"
                className={
                  firstPack
                    ? `et-btn et-btn-text ${styles.textlink}`
                    : `et-btn ${styles.ctaPrimary}`
                }
                onClick={submit}
              >
                <span>{t('resendBtn')}</span>
              </button>
              <button
                type="button"
                className={`et-btn ${firstPack ? 'et-btn-text' : 'et-btn-alt'} ${styles.textlink}`}
                onClick={() => {
                  reset();
                  setEmail('');
                }}
              >
                {t('otherEmail')}
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className={styles.copy}>
              <h2 className={styles.title}>{title}</h2>
              {lead && <p className={styles.lead}>{lead}</p>}
              {accountNote && <p className={styles.accountNote}>{accountNote}</p>}
            </div>

            <div className={styles.credentials}>
              <form
                className={styles.form}
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <label className={editorial ? styles.srOnly : styles.address} htmlFor={emailId}>
                  {t(firstPack ? 'firstPackEmail' : 'emailLabel')}
                </label>
                <input
                  id={emailId}
                  className={styles.input}
                  type="email"
                  inputMode="email"
                  placeholder={t('emailPlaceholder')}
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setInvalid('');
                    if (state === 'error') reset();
                  }}
                  aria-invalid={Boolean(feedback) && !quiet}
                  aria-describedby={feedback ? feedbackId : undefined}
                />
                {/* Kompakte Querformate reservieren nur bei einer Meldung Platz. */}
                <p
                  id={feedbackId}
                  className={[styles.feedback, quiet ? styles.feedbackQuiet : '']
                    .filter(Boolean)
                    .join(' ')}
                  role={feedback ? (quiet ? 'status' : 'alert') : undefined}
                  aria-live="polite"
                >
                  {feedback}
                </p>
                <button
                  type="submit"
                  className={`et-btn ${styles.ctaPrimary}`}
                  disabled={state === 'sending'}
                >
                  <span>{t(editorial ? 'sendLinkBtn' : 'requestLink')}</span>
                </button>
              </form>

              {editorial && (
                <p className={styles.or} aria-hidden="true">
                  {t('dividerOr')}
                </p>
              )}

              <button
                type="button"
                className={`et-btn et-btn-alt ${styles.ctaGoogle}`}
                onClick={google.start}
                onPointerEnter={warmOnIntent}
                onPointerDown={warmOnIntent}
                onFocus={warmOnIntent}
                disabled={google.phase === 'busy'}
                aria-busy={google.phase === 'busy'}
              >
                <GoogleMark />
                <span>{t('googleBtn')}</span>
              </button>

              <p className={styles.legal}>
                {t('legalLead')}{' '}
                <a className={styles.legalLink} href={agbHref}>
                  {t('termsLink')}
                </a>{' '}
                {t('legalAnd')}{' '}
                <a className={styles.legalLink} href={dsHref}>
                  {t('privacyLink')}
                </a>
                .
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Die animierte Variante zeigt zwei öffentliche Must Eats hinter dem Starter Pack. */
export function LoginSceneArt({
  animated = false,
  alt = '',
}: { animated?: boolean; alt?: string } = {}) {
  if (animated)
    return (
      <div
        className={styles.art}
        aria-hidden={alt ? undefined : true}
        onPointerMove={(event) => {
          if (
            event.pointerType !== 'mouse' ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
          )
            return;
          const el = event.currentTarget;
          const rect = el.getBoundingClientRect();
          el.style.setProperty(
            '--tilt-x',
            (0.5 - (event.clientY - rect.top) / rect.height) * 10 + 'deg'
          );
          el.style.setProperty(
            '--tilt-y',
            ((event.clientX - rect.left) / rect.width - 0.5) * 14 + 'deg'
          );
        }}
        onPointerLeave={(event) => {
          event.currentTarget.style.removeProperty('--tilt-x');
          event.currentTarget.style.removeProperty('--tilt-y');
        }}
      >
        {['008', '009'].map((id) => (
          <Image
            key={id}
            className={styles.peek}
            src={`/pics/home/must-eat-${id}-360.webp`}
            width={360}
            height={495}
            alt=""
            draggable={false}
            unoptimized
            loading="eager"
          />
        ))}
        <div className={styles.pack}>
          <Image
            src={PACK_ART}
            unoptimized
            loading="eager"
            fetchPriority="high"
            alt={alt}
            width={PACK_WIDTH}
            height={PACK_HEIGHT}
            draggable={false}
            onLoad={(event) => event.currentTarget.parentElement?.setAttribute('data-loaded', '')}
            onError={(event) => event.currentTarget.parentElement?.setAttribute('data-loaded', '')}
          />
        </div>
      </div>
    );
  return (
    <div className={`${styles.art} ${styles.artPack}`} aria-hidden={alt ? undefined : true}>
      <Image
        src={PACK_ART}
        loading="eager"
        alt={alt}
        width={PACK_WIDTH}
        height={PACK_HEIGHT}
        sizes={PACK_SIZES}
      />
    </div>
  );
}

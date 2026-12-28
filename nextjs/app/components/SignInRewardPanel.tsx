'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useLocale } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { waitForImageSessionSync } from '@/lib/auth/AuthContext';
import { PROFILE_PATH, shouldGoToProfile } from '@/lib/auth/afterSignIn';
import { identityStepPrefill, saveIdentity } from '@/lib/auth/identityStep';
import type { AvatarChoice } from '@/lib/firebase/useUserProfile';
import { useDialogFocus } from '@/lib/useDialogFocus';
import { useDialogViewport } from '@/lib/useDialogViewport';
import { flyToCover } from './flyToCover';
import { starterFace } from '@/lib/must-eat/cardImage';
import AuthSurfaceLoading from './AuthSurfaceLoading';
import AvatarChoices from './profile/AvatarChoices';
import RewardFan from './RewardFan';
import WelcomeHeader from './WelcomeHeader';
import styles from './Welcome.module.css';

const copy = {
  de: {
    label: 'Dein Einstieg in Eat This',
    later: 'Später einrichten',
    skip: 'Direkt ins Deck',
    close: 'Schließen',
    title: 'Dein Sammelalbum.',
    name: 'Wie heißt du?',
    character: 'Dein Charakter',
    next: 'Zum Starter Pack',
    busy: 'Speichert …',
    error: 'Etwas ist schiefgelaufen. Versuch es nochmal.',
    gift: 'Für dich',
    pack: 'Dein Starter Pack.',
    open: 'Pack öffnen',
    new: 'neue',
    single: '1 neues Must Eat.',
    empty: 'Dein Deck ist bereit.',
    saved: 'Deine Karten sind im Deck.',
    savedSingle: 'Deine Karte ist im Deck.',
    spots: 'Auf der Map findest du die Spots dazu.',
    spot: 'Auf der Map findest du den Spot dazu.',
    album: 'Mein Deck',
    map: 'Map öffnen',
  },
  en: {
    label: 'Your introduction to Eat This',
    later: 'Set up later',
    skip: 'Go straight to deck',
    close: 'Close',
    title: 'Your card album.',
    name: 'What’s your name?',
    character: 'Your character',
    next: 'Go to Starter Pack',
    busy: 'Saving …',
    error: 'Something went wrong. Please try again.',
    gift: 'For you',
    pack: 'Your Starter Pack.',
    open: 'Open pack',
    new: 'new',
    single: '1 new Must Eat.',
    empty: 'Your deck is ready.',
    saved: 'Your cards are in your deck.',
    savedSingle: 'Your card is in your deck.',
    spots: 'Find the spots on the map.',
    spot: 'Find the spot on the map.',
    album: 'My deck',
    map: 'Open map',
  },
};

type Identity = { name: string };
type Preview = {
  identity: Identity | null;
  faces: string[];
  labels: string[];
  step?: 'cards' | 'pack';
  finish: (name: string, avatar: AvatarChoice) => void;
};

export default function SignInRewardPanel({
  cards,
  labels,
  preview,
  chooseCover,
}: {
  cards: string[];
  labels: Record<string, string>;
  preview?: Preview;
  chooseCover?: (front: number) => void;
}) {
  const [imageSyncFinished, setImageSyncFinished] = useState(false);
  const [identity, setIdentity] = useState<Identity | null | undefined>(preview?.identity);
  useEffect(() => {
    if (preview) return;
    let active = true;
    void waitForImageSessionSync().then(() => {
      if (active) setImageSyncFinished(true);
    });
    identityStepPrefill()
      .catch(() => null)
      .then((value) => {
        if (active) setIdentity(value);
      });
    return () => {
      active = false;
    };
  }, [preview]);
  if (identity === undefined) return <AuthSurfaceLoading layer="tour" />;
  // Die Tour kann sofort starten. Die Kartenbilder brauchen die Bild-Sitzung.
  const faces = preview?.faces ?? cards.map((id) => (imageSyncFinished ? starterFace(id) : null));
  return (
    <Welcome
      identity={identity}
      faces={faces}
      labels={preview?.labels ?? cards.map((id) => labels[id])}
      preview={preview}
      chooseCover={chooseCover}
    />
  );
}

function Welcome({
  identity,
  faces,
  labels,
  preview,
  chooseCover,
}: {
  identity: Identity | null;
  faces: (string | null)[];
  labels: string[];
  preview?: Preview;
  chooseCover?: (front: number) => void;
}) {
  const t = copy[useLocale() === 'en' ? 'en' : 'de'];
  const pathname = usePathname();
  const profileLink = !preview && shouldGoToProfile(pathname) ? PROFILE_PATH : undefined;
  const [step, setStep] = useState<'identity' | 'pack' | 'cards' | 'closed'>(
    preview?.step ?? (identity ? 'identity' : 'pack')
  );
  const [name, setName] = useState(identity?.name ?? '');
  const [index, setIndex] = useState(0);
  const [avatar, setAvatar] = useState<AvatarChoice>(2);
  const [status, setStatus] = useState<'idle' | 'busy' | 'error'>('idle');
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const active = step !== 'closed';
  const busy = status === 'busy';
  const first = name.trim().split(/\s+/)[0];
  const close = () => {
    setStep('closed');
    preview?.finish(first, avatar);
  };
  function skipSetup() {
    setName(identity?.name ?? '');
    setAvatar(2);
    setStatus('idle');
    setStep('pack');
  }
  function openDeck() {
    if (panel.current) flyToCover(panel.current);
    chooseCover?.(index);
    close();
  }
  // Die Hülle reißt an ihrer bisherigen Position auf, auch wenn der Text darunter wechselt.
  function openPack() {
    const pack = panel.current?.querySelector<HTMLElement>('[data-starter-wrapper]');
    if (!pack?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setStep('cards');
      return;
    }
    const before = pack.getBoundingClientRect();
    const width = pack.offsetWidth;
    flushSync(() => setStep('cards'));
    const after = pack.getBoundingClientRect();
    if (!after.width) return;
    const dy = before.top + before.height / 2 - after.top - after.height / 2;
    const scale = width / pack.offsetWidth;
    const fit = pack.parentElement!.clientHeight / (pack.offsetHeight * 1.15);
    pack.animate(
      [
        { translate: '0 ' + dy + 'px', scale: String(scale), easing: 'ease-out' },
        { translate: '0 0', scale: String(Math.min(scale, fit)), offset: 0.34 },
        { translate: '0 0', scale: '1' },
      ],
      { duration: 820, easing: 'linear' }
    );
  }

  useDialogFocus(active, panel, trigger);
  useDialogViewport(panel, active);
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [active]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (panel.current) panel.current.scrollTop = 0;
  }, [step]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!first || busy) return;
    setStatus('busy');
    try {
      if (!preview) await saveIdentity(name.trim(), avatar);
      setStatus('idle');
      setStep('pack');
    } catch {
      setStatus('error');
    }
  }

  if (!active) return null;
  const count = faces.length;
  const cards = step === 'cards';
  return createPortal(
    <div
      ref={panel}
      className={`homeV2 ${styles.layer}`}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label={t.label}
      data-step={step}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
    >
      <div className={styles.frame}>
        <WelcomeHeader
          action={step === 'identity' ? t.later : cards ? t.close : t.skip}
          href={step === 'pack' ? profileLink : undefined}
          disabled={busy}
          onClose={step === 'identity' ? skipSetup : close}
        />
        {step === 'identity' ? (
          <form onSubmit={submit} className={styles.identity}>
            <h2 className={styles.title} ref={heading} tabIndex={-1}>
              {t.title}
            </h2>
            <label className={styles.field}>
              {t.name}
              <input
                autoComplete="given-name"
                maxLength={40}
                required
                value={name}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div className={styles.choices}>
              <h3>{t.character}</h3>
              <AvatarChoices
                selected={avatar}
                onChange={setAvatar}
                disabled={busy}
              />
            </div>
            <div className={styles.continue}>
              {status === 'error' && <p role="alert">{t.error}</p>}
              <button type="submit" className="et-btn et-btn-lg" disabled={busy || !first}>
                {busy ? t.busy : t.next}
              </button>
            </div>
          </form>
        ) : (
          <div className={styles.reward}>
            <h2 className={styles.title} ref={heading} tabIndex={-1} key={step}>
              {cards ? (
                count > 1 ? (
                  <>
                    {count} {t.new}
                    <br />
                    Must Eats.
                  </>
                ) : count ? (
                  t.single
                ) : (
                  t.empty
                )
              ) : first ? (
                <>
                  {t.gift},<br />
                  <span style={{ fontSize: Math.max(0.45, Math.min(1, 8 / first.length)) + 'em' }}>
                    {first}.
                  </span>
                </>
              ) : (
                t.pack
              )}
            </h2>
            <RewardFan
              faces={faces}
              index={index}
              setIndex={setIndex}
              labels={labels}
              open={cards}
              onOpen={openPack}
              label={t.open}
            />
            <div className={styles.outcome}>
              {cards ? (
                <>
                  {count > 0 && (
                    <p className={styles.saved}>
                      {count === 1 ? t.savedSingle : t.saved}
                      <br />
                      {count === 1 ? t.spot : t.spots}
                    </p>
                  )}
                  {profileLink ? (
                    <Link className="et-btn et-btn-lg" href={profileLink} onClick={openDeck}>
                      {t.album}
                    </Link>
                  ) : (
                    <button className="et-btn et-btn-lg" onClick={openDeck}>
                      {t.album}
                    </button>
                  )}
                  <Link
                    className="et-btn et-btn-text"
                    href="/map"
                    onClick={() => setStep('closed')}
                  >
                    {t.map}
                  </Link>
                </>
              ) : (
                <button className="et-btn et-btn-lg" onClick={openPack}>
                  {t.open}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

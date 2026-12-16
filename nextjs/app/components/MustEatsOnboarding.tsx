'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '@/lib/useDialogFocus';
import { useTranslation } from '@/lib/i18n';
import { useLoginModal } from '@/lib/auth';
import { prefersReducedMotion } from '@/lib/guestCardShake';
import { Link } from '@/i18n/navigation';
import { resolveUnlockedMustEatIds } from '@/lib/map';
import MapPhoneArtwork from './MapPhoneArtwork';
import Image from './SiteImage';
import { pickOnboardingDemoCard } from '@/lib/home/mustEatsGallery';
import type { InitialMustEatsData } from '@/lib/map/initial-surface-data';
import styles from './MustEatsOnboarding.module.css';
import tour from './Tour.module.css';
import StarterPack3D from './StarterPack3D';
import CardTapCue, { CARD_TAP_CUE_MS } from './CardTapCue';
import { categoryArt } from '@/lib/categoryArt';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';

// Die Map-Aufnahmen zeigen das Sabich bei Kitten Deli. Wenn diese Karte
// nicht mehr öffentlich ist, bleibt die Demo bei der Kiezansicht.
const MAP_CARD = 'mustead-main-14';
const CARD_BACK = '/pics/card-back.webp?v=20261028';
const BOOSTER_ART = categoryArt('pizza')!;
const SLIDES = [
  { kicker: 'mustEats.onb1Kicker', title: 'mustEats.onb1Title', body: 'mustEats.onb1Body' },
  { kicker: 'mustEats.onb2Kicker', title: 'mustEats.onb2Title', body: 'mustEats.onb2Body' },
  { kicker: 'mustEats.onb3Kicker', title: 'mustEats.onb3Title', body: 'mustEats.onb3Body' },
] as const;

// Die drei Kapitel teilen sich eine Zeitleiste. Beim Anhalten bleibt auch
// die Zeit bis zur nächsten Geste erhalten.
const SCENES = [
  { step: 0, ms: 7500 },
  { step: 1, ms: 5500 },
  { step: 1, ms: CARD_TAP_CUE_MS },
  { step: 1, ms: 6000 },
  { step: 2, ms: 0 },
] as const;
const END = SCENES.length - 1;

function PlaybackIcon({ playing = false }: { playing?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
      <path
        fillRule="evenodd"
        d={
          playing
            ? 'M12 0a12 12 0 1 1 0 24 12 12 0 1 1 0-24M8 7v10h3V7zm5 0v10h3V7z'
            : 'M12 0a12 12 0 1 1 0 24 12 12 0 1 1 0-24M9 6.5v11l9-5.5z'
        }
      />
    </svg>
  );
}

interface Props {
  initialMapData: InitialMustEatsData;
  tone?: 'paper' | 'ink' | 'sheet' | 'plain';
  /** Preserve the chosen map card when opening sign-in from its detail. */
  starterMustEatId?: string;
  triggerLabel?: string;
}

export default function MustEatsOnboarding({
  initialMapData,
  tone = 'paper',
  starterMustEatId,
  triggerLabel,
}: Props) {
  const { lang, t } = useTranslation();
  const { open: openLogin } = useLoginModal();
  const [open, setOpen] = useState(false);
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [still, setStill] = useState(false);
  const [manualBack, setManualBack] = useState<boolean | null>(null);
  const step = SCENES[scene].step;
  const last = scene === END;
  const showBack = manualBack ?? (scene === 1 || scene === 2);
  const showTapCue = scene === 2 && manualBack === null;
  const timer = useRef<{ scene: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, panelRef, triggerRef);

  function jump(next: number, play = false) {
    timer.current = null;
    setScene(next);
    setStill(!play);
    setManualBack(null);
    setPlaying(play);
  }

  function reopen() {
    jump(0, !prefersReducedMotion());
    setOpen(true);
  }

  useEffect(() => {
    if (!open || !playing || last) return;
    const began = performance.now();
    const duration = timer.current?.scene === scene ? timer.current.left : SCENES[scene].ms;
    const current = { scene, left: duration };
    timer.current = current;
    const id = window.setTimeout(() => {
      timer.current = null;
      setScene(scene + 1);
      if (scene + 1 === END) setPlaying(false);
    }, duration);
    const pause = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', pause);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', pause);
      current.left = Math.max(0, duration - (performance.now() - began));
    };
  }, [open, playing, scene, last]);

  const close = useCallback(() => {
    setOpen(false);
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const heading = [...(copyRef.current?.querySelectorAll('h2') ?? [])].find(
      (h) => h.getClientRects().length
    );
    if (step === 0 || !panelRef.current?.querySelector('header :focus'))
      heading?.focus({ preventScroll: true });
  }, [open, step]);

  const { demo, sides } = useMemo(() => {
    const ids = resolveUnlockedMustEatIds({
      uid: null,
      storedUnlockedIds: new Set<string>(),
      revealedMustEatIds: new Set(initialMapData.revealedMustEatIds),
    });
    const cards = initialMapData.mustEats.filter((card) => ids.has(card._id) && card.image);
    const demo = cards.find((card) => card._id === MAP_CARD) ?? pickOnboardingDemoCard(cards, ids);
    return { demo, sides: cards.filter((card) => card !== demo).slice(0, 2) };
  }, [initialMapData]);

  // CSS animation-play-state does not pause transitions. Keep manual
  // flips interactive even when the walkthrough itself is paused.
  useEffect(() => {
    if (step !== 1 || manualBack !== null) return;
    for (const motion of cardRef.current?.getAnimations?.() ?? []) {
      if (!('transitionProperty' in motion) || motion.transitionProperty !== '--et-card-turn') continue;
      if (playing) motion.play();
      else motion.pause();
    }
  }, [step, playing, manualBack]);

  function handleFlipTap() {
    setPlaying(false);
    setManualBack(!showBack);
    setStill(true);
  }

  // Die Startseite und die Map verwenden denselben Dialog.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  const de = lang === 'de';

  const flipper = (
    <div
      data-testid="onb-flipper"
      className={showBack ? `${tour.flipper} ${tour.flipped}` : tour.flipper}
    >
      {/* 242 px breit: am Retina-Bildschirm dieselbe 720er, die das Raster
          darunter schon geladen hat. Eigener `key` je Motiv: sonst schreibt
          React das vorhandene <img> um, und Safari laedt dabei zwei Varianten. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={demo?.image ?? 'back'}
        className={tour.face}
        sizes="242px"
        srcSet={mustEatCardSrcSet(demo?.image)}
        src={mustEatCardSrc(demo?.image, 360) ?? CARD_BACK}
        alt={demo?.dish ?? ''}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={`${tour.face} ${tour.back}`} src={CARD_BACK} alt="" aria-hidden="true" />
    </div>
  );

  const copy = (kicker: string, title: string, body: string) => (
    <>
      <p className={tour.kicker}>{t(kicker)}</p>
      <h2 tabIndex={-1} className={tour.headline}>
        {t(title)}
      </h2>
      <p className={tour.body}>{t(body)}</p>
    </>
  );

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={
          tone === 'ink'
            ? `et-btn et-btn-text ${styles.how} ${styles.howInk}`
            : tone === 'sheet'
              ? `et-btn et-btn-text et-btn-sm ${styles.howSheet}`
              : tone === 'plain'
                ? `et-btn et-btn-text ${styles.how} ${styles.howPlain}`
                : `et-btn et-btn-text ${styles.how}`
        }
        onClick={reopen}
      >
        {tone === 'plain' && <PlaybackIcon />}
        {triggerLabel ?? t('mustEats.howItWorks')}
      </button>

      {open &&
        createPortal(
          <div className={tour.layer}>
            <div
              ref={panelRef}
              tabIndex={-1}
              className={tour.panel}
              data-must-eats-onboarding=""
              data-step={step}
              role="dialog"
              aria-modal="true"
              aria-label={triggerLabel ?? t('mustEats.howItWorks')}
            >
              <header className={tour.header}>
                <button
                  type="button"
                  className="et-btn et-btn-sm et-btn-text"
                  onClick={() => {
                    if (last) jump(0, true);
                    else {
                      setManualBack(null);
                      setStill(false);
                      setPlaying(!playing);
                    }
                  }}
                >
                  <PlaybackIcon playing={playing} />
                  {last ? (de ? 'Nochmal' : 'Replay') : playing ? 'Pause' : de ? 'Abspielen' : 'Play'}
                </button>
                <span
                  className={tour.progress}
                  role="group"
                  aria-label={de ? `Schritt ${step + 1} von 3` : `Step ${step + 1} of 3`}
                >
                  {SLIDES.map((s, i) => (
                    <span key={s.title} className={step === i ? tour.active : undefined} />
                  ))}
                </span>
                <button type="button" className="et-btn et-btn-text et-btn-sm" onClick={close}>
                  {last ? t('mustEats.onbClose') : de ? 'Überspringen' : 'Skip'}
                </button>
              </header>

              <div
                key={step}
                className={tour.art}
                data-still={still || undefined}
                data-paused={!playing || undefined}
              >
                {last ? (
                  <>
                    <div
                      data-testid="onb-starter-pack"
                      data-guest-only=""
                      className={tour.packPreview}
                      role="img"
                      aria-label="Eat This Starter Pack"
                    >
                      <StarterPack3D fit />
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      data-testid="onb-pack"
                      data-auth-only=""
                      className={tour.artImg}
                      src={BOOSTER_ART}
                      alt="Booster Pack"
                    />
                  </>
                ) : step === 0 ? (
                  <div className={tour.cardBox}>
                    {sides.map((card) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={card._id}
                        className={styles.side}
                        alt=""
                        sizes="180px"
                        srcSet={mustEatCardSrcSet(card.image)}
                        src={mustEatCardSrc(card.image, 360)}
                      />
                    ))}
                    {flipper}
                  </div>
                ) : (
                  <>
                    <div className={styles.phone} aria-hidden="true">
                      <MapPhoneArtwork alt="" fit>
                        <div className={styles.screens}>
                          <Image
                            src={`/pics/must-eats/kitten-deli-kiez-${lang}.webp`}
                            unoptimized
                            loading="eager"
                            alt=""
                            width={440}
                            height={894}
                          />
                          {demo?._id === MAP_CARD && (
                            <>
                              <Image
                                className={styles.spot}
                                src={`/pics/must-eats/kitten-deli-detail-${lang}.webp`}
                                unoptimized
                                loading="eager"
                                alt=""
                                width={440}
                                height={894}
                              />
                              {scene === 1 && (
                                <div className={styles.pinTap}>
                                  <CardTapCue />
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </MapPhoneArtwork>
                    </div>
                    <div ref={cardRef} className={`${tour.cardBox} ${styles.example}`}>
                      <button
                        type="button"
                        className={tour.flipTap}
                        data-tapping={showTapCue ? '' : undefined}
                        onClick={handleFlipTap}
                        aria-label={t('mustEats.onbFlipAria')}
                      >
                        {flipper}
                        {showTapCue && <CardTapCue />}
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className={tour.copy} ref={copyRef} aria-live="polite">
                {last ? (
                  <>
                    <div data-auth-only="">
                      {copy(SLIDES[step].kicker, SLIDES[step].title, SLIDES[step].body)}
                    </div>
                    <div data-guest-only="">
                      {copy(
                        'mustEats.onbStarterKicker',
                        'mustEats.onbStarterTitle',
                        'mustEats.onbStarterBody'
                      )}
                    </div>
                  </>
                ) : (
                  copy(SLIDES[step].kicker, SLIDES[step].title, SLIDES[step].body)
                )}
              </div>

              <footer className={tour.footer}>
                {!last ? (
                  <div className={tour.actions}>
                    <button
                      type="button"
                      className={`et-btn et-btn-text et-btn-sm ${tour.quiet}`}
                      disabled={step === 0}
                      onClick={() => jump(0)}
                    >
                      {de ? 'Zurück' : 'Back'}
                    </button>
                    <button
                      type="button"
                      className={`et-btn ${tour.action}`}
                      onClick={() => jump(step === 0 ? 1 : END, step === 0 && playing)}
                    >
                      {t('mustEats.onbNext')}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className={tour.actions} data-testid="onb-actions-auth" data-auth-only="">
                      <Link
                        prefetch={false}
                        className={`et-btn et-btn-text et-btn-sm ${tour.quiet}`}
                        href="/packs"
                        onClick={close}
                      >
                        {t('mustEats.onbPacksCta')}
                      </Link>
                      <button type="button" className={`et-btn ${tour.action}`} onClick={close}>
                        {t('mustEats.onbStart')}
                      </button>
                    </div>
                    <div className={tour.actions} data-testid="onb-actions-guest" data-guest-only="">
                      <button
                        type="button"
                        className={`et-btn et-btn-text et-btn-sm ${tour.quiet}`}
                        onClick={close}
                      >
                        {t('mustEats.onbStart')}
                      </button>
                      {/* Öffnet das Anmelde-Fenster direkt (Starter-Modus), statt
                          erst zur Startseite zu springen. */}
                      <button
                        type="button"
                        className={`et-btn ${tour.action}`}
                        onClick={() => {
                          close();
                          if (starterMustEatId) {
                            openLogin({ kind: 'card', mustEatId: starterMustEatId });
                          } else {
                            openLogin();
                          }
                        }}
                      >
                        {t('mustEats.onbStarterCta')}
                      </button>
                    </div>
                  </>
                )}
              </footer>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

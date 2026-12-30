'use client';

import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { optimizedImageSrc } from '@/lib/optimizedImage';
import { useLocale, useTranslations } from 'next-intl';
import LoginBoard from './LoginBoard';
import StarterPack3D from './StarterPack3D';
import styles from './StarterPackSignup.module.css';

const PREVIEW_CARDS = ['007', '011', '009'].map(number =>
  optimizedImageSrc(`/pics/home/must-eat-${number}.webp?v=20261103`, 384)
);

const CARD_BACK = '/pics/card-back-360.webp';
// Small groups peel off the stack. Each path clears either the top or a
// side of the viewport, with a different roll and tilt as the card turns.
// Release (ms), horizontal travel, rise, duration (ms), spin and bank (deg).
const FLIGHTS = [
  [   0,  -.48,   1, 1490,  -76,  37],
  [  86,     1, .32, 1580,  114, -48],
  [ 133,    -1, .06, 1350, -138,  24],
  [ 275,   .18,   1, 1360,   63,  52],
  [ 312,   1.2,   1, 1510,  -92, -31],
  [ 402, -1.24,   1, 1430, -172, -53],
  [ 470,    -1, .53, 1660,   89,  41],
  [ 621,   .72,   1, 1590,  155,  26],
  [ 670,  -.09,   1, 1280,  -48, -46],
  [ 725,    -1, .19, 1270, -103,  55],
  [ 798,     1, .12, 1760,  128, -36],
  [ 943,  -.81,   1, 1570,   74,  32],
  [1015,   .37,   1, 1430, -115, -54],
  [1058,     1, .66, 1610,  176,  41],
  [1190,    -1, .39, 1440, -156, -28],
  [1278,  -.29,   1, 1520,   91,  51],
  [1400,   .93,   1, 1450,  126, -38],
] as const;

const BACKS = FLIGHTS.map(([wait, x, rise, duration, spin, bank], index) => ({
  '--layer': FLIGHTS.length - index,
  '--wait': `${wait}ms`,
  '--duration': `${duration}ms`,
  '--reach': rise === 1 ? 'var(--up)' : x < 0 ? 'var(--left)' : 'var(--right)',
  '--travel': `calc(${x} * var(--reach))`,
  '--lift': `calc(${-rise} * var(--reach))`,
  '--spin': `${spin}deg`,
  '--bank': `${bank}deg`,
}) as CSSProperties);

// Bei einem Direkteinstieg über #hub-starter kann der erste Tipp vor React ankommen.
// Nur dieser Button übernimmt ihn. Nach dem Einhängen übernimmt React alle Klicks.
const EARLY_PREVIEW = `(() => {
  const button = document.currentScript.parentElement;
  let tapped = false;
  function remember(event) {
    if (!button.isConnected) window.removeEventListener('click', remember, true);
    if (event.target !== button) return;
    event.stopPropagation();
    tapped = true;
  }
  window.addEventListener('click', remember, true);
  button.takeEarlyPreview = () => {
    window.removeEventListener('click', remember, true);
    delete button.takeEarlyPreview;
    return tapped;
  };
})();`;

/** Only the homepage preview opens. The tour and email panels keep the 3D pack. */
function PackPreview() {
  const en = useLocale() === 'en';
  const stage = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [unsealed, setUnsealed] = useState(false);
  const manual = useRef(false);
  const toggle = useRef<HTMLButtonElement & { takeEarlyPreview?: () => boolean }>(null);

  useLayoutEffect(() => {
    const button = toggle.current;
    if (button?.takeEarlyPreview?.()) button.click();
  }, []);

  // Let the floating WebGL pack turn face-on before switching to the split foil.
  useEffect(() => {
    if (!open) return;
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 360;
    const timer = window.setTimeout(() => setUnsealed(true), delay);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const node = stage.current;
    if (!node || !('IntersectionObserver' in window)) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    let visible = false;
    let alive = true;
    let ready: Promise<unknown> | undefined;
    const prepare = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      prepare.disconnect();
      ready = Promise.all([...PREVIEW_CARDS, CARD_BACK].map(src => {
        const image = new Image();
        image.src = src;
        return image.decode();
      })).catch(() => undefined);
    }, { rootMargin: '320px' });
    const observe = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .55;
      window.clearTimeout(timer);
      if (!entry.isIntersecting) {
        manual.current = false;
        setOpen(false);
        setUnsealed(false);
      } else if (visible && !motion.matches) {
        timer = window.setTimeout(async () => {
          await ready;
          if (alive && visible && !manual.current && !motion.matches) setOpen(true);
        }, 760);
      }
    }, { threshold: [0, .55] });
    prepare.observe(node);
    observe.observe(node);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      prepare.disconnect();
      observe.disconnect();
    };
  }, []);

  return (
    <div ref={stage} className={styles.preview} data-pack-preview="" data-aligning={open && !unsealed || undefined} data-pack-open={unsealed || undefined}>
      <StarterPack3D />
      {unsealed && (
        <div className={styles.burst} aria-hidden="true">
          {BACKS.map((style, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={index} src={CARD_BACK} className={`${styles.prize} ${styles.hiddenCard}`} style={style} width="760" height="1044" alt="" />
          ))}
          {PREVIEW_CARDS.map(src => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} className={styles.prize} width="760" height="1044" alt="" />
          ))}
        </div>
      )}
      <button
        ref={toggle}
        type="button"
        className={styles.packToggle}
        aria-label={en ? 'Preview starter pack' : 'Starter Pack ansehen'}
        aria-pressed={open}
        onClick={() => {
          manual.current = true;
          setUnsealed(false);
          setOpen(!open);
        }}
      >
        <script dangerouslySetInnerHTML={{ __html: EARLY_PREVIEW }} />
      </button>
    </div>
  );
}

/**
 * Die Starter-Pack-Anmeldung auf der Startseite nutzt dasselbe Formular
 * wie das Anmelde-Modal (LoginBoard).
 *
 * Nach der Anmeldung versteckt `data-guest-only` diese Tafel (globals.css); der
 * Wartescreen liegt als Portal darüber und bleibt die Haltezeit stehen. Ein
 * neues Konto bekommt danach die Starter-Pack-Einblendung (siehe
 * signInArrival).
 */
export default function StarterPackSignup() {
  const t = useTranslations('modals.login');

  return (
    <section
      // Anchor target: the Must-Eats onboarding sends logged-out visitors here
      // from its last slide (#hub-starter), same convention as #hub-fragremy.
      id="hub-starter"
      className={`homeV2 hv-section hv-wrap ${styles.scene}`}
      data-hub-starter=""
      data-red-sheet=""
      data-guest-only=""
      aria-label={t('homePackTitle')}
    >
      <div>
        <LoginBoard
          editorial
          art={<PackPreview />}
          title={t('homePackTitle')}
          lead={t('homePackLead')}
          googleWarmup="intent"
        />
      </div>
    </section>
  );
}

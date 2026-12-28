'use client';

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type CSSProperties,
} from 'react';
import { preload } from 'react-dom';
import { useLocale } from 'next-intl';
import styles from './RewardFan.module.css';

const PACK = '/pics/home/starter-pack-front.webp?v=20261030';
const BACK = '/pics/card-back.webp?v=20261028';

// Die ersten Karten steigen weiter nach hinten. Die Titelkarte kommt zuletzt
// und bleibt beim Einsammeln oben. Angaben in Prozent der Kartengröße.
const FIRST_DRAW = 820;
const INTERVAL = 43;
const ease = 'cubic-bezier(.2,.72,.24,1)';
const paths = [
  // seitlicher Versatz, Scheitelhöhe, Höhe beim Einsammeln, Drehung
  [-52, 48, -22, -28],
  [40, 30, 12, 24],
  [8, 48, -30, -9],
  [-23, 30, 21, 17],
  [53, 44, -22, 32],
  [-8, 43, -8, -24],
  [-54, 24, 13, -12],
  [25, 45, -25, 14],
  [-31, 50, -32, -21],
  [45, 23, 25, 12],
  [-16, 37, 5, 23],
  [11, 33, 24, -18],
  [46, 44, -7, 17],
  [-47, 33, -5, -24],
  [2, 48, -27, 8],
  [-36, 23, 26, -9],
  [37, 27, 21, 19],
  [-26, 39, -14, -16],
  [27, 44, -16, 13],
  [0, 28, 4, -4],
] as const;

function pose(x: number, y: number, angle: number, size: number) {
  return `translate(${x}%, ${y}%) rotate(${angle}deg) scale(${size})`;
}

function drawCards(fan: HTMLDivElement, lastDraw: number) {
  const cards = Array.from(fan.querySelectorAll<HTMLButtonElement>('[data-position]'));
  const animations: Animation[] = [];
  const end = lastDraw + 2490;
  // Auf kurzen Displays bleibt der höchste Punkt unter der Überschrift.
  const ceiling = Math.min(1, fan.parentElement!.clientHeight / (fan.clientWidth * 1.15));
  cards.forEach((card, index) => {
    const order = cards.length - 1 - index;
    const start = FIRST_DRAW + order * INTERVAL;
    const [x, height, y, angle] = paths[paths.length - 1 - (index % paths.length)];
    const peak = start + 530 + (height - 28) * 9;
    const scale = 0.245 + 0.17 * (order / cards.length);
    const gather = lastDraw + 1260 + order * 12;
    const inside = pose(0, 31, 0, 0.41);
    const at = (ms: number, transform: string, easing = 'linear') => ({
      offset: ms / end,
      transform,
      easing,
      visibility: 'visible',
      zIndex: order + 1,
    });
    const flight = card.animate(
      [
        { ...at(0, inside), visibility: 'hidden' },
        { ...at(start - 1, inside), visibility: 'hidden' },
        at(start, inside, 'cubic-bezier(.32,.08,.68,.59)'),
        at(start + 215, pose(x * 0.1, -12, angle * 0.13, 0.41), 'cubic-bezier(.18,.48,.42,1)'),
        at(
          peak,
          pose(x * 1.12, -height * ceiling, angle * 1.28, scale),
          'cubic-bezier(.34,0,.4,1)'
        ),
        at(gather, pose(x, y * ceiling, angle, scale + 0.055), 'cubic-bezier(.58,.04,.2,1)'),
        at(gather + 500, pose(0, 1, 0, 0.74), ease),
        { offset: 1, visibility: 'visible', zIndex: order + 1 },
      ],
      { duration: end }
    );
    // Die Karten drehen sich einzeln über der offenen Hülle um.
    const flipAt = peak - 285 + (order % 3) * 48;
    const flip = card.firstElementChild!.animate(
      [
        { transform: 'rotateY(180deg)', offset: 0 },
        { transform: 'rotateY(180deg)', offset: flipAt / end, easing: 'cubic-bezier(.4,0,.18,1)' },
        { transform: 'rotateY(0deg)', offset: (flipAt + 560) / end },
        { transform: 'rotateY(0deg)', offset: 1 },
      ],
      { duration: end }
    );
    animations.push(flight, flip);
  });
  return () => animations.forEach((a) => a.cancel());
}

export default function RewardFan({
  faces,
  index,
  setIndex,
  labels,
  open,
  onOpen,
  label,
}: {
  faces: (string | null)[];
  index: number;
  setIndex: (i: number) => void;
  labels: string[];
  open: boolean;
  onOpen: () => void;
  label: string;
}) {
  preload('/pics/card-back-360.webp', { as: 'image' });
  const en = useLocale() === 'en';
  const descriptionId = useId();
  const [zoom, setZoom] = useState(false);
  const start = useRef<number | null>(null);
  const fan = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const count = faces.length;
  const lastDraw = FIRST_DRAW + Math.max(0, count - 1) * INTERVAL;
  useLayoutEffect(() => {
    const node = fan.current;
    if (!open || !node?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      return;
    return drawCards(node, lastDraw);
  }, [open, lastDraw]);
  const change = (by: number) => {
    if (count) {
      const next = (index + by + count) % count;
      setIndex(next);
      if (fan.current?.contains(document.activeElement)) {
        requestAnimationFrame(() =>
          fan.current
            ?.querySelector<HTMLButtonElement>('[data-position="front"]')
            ?.focus({ preventScroll: true })
        );
      }
    }
    setZoom(false);
  };
  function lean(event: PointerEvent<HTMLButtonElement>) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    target.style.setProperty(
      '--tilt',
      ((event.clientX - rect.left) / rect.width - 0.5) * 18 + 'deg'
    );
    target.style.setProperty(
      '--lift',
      (0.5 - (event.clientY - rect.top) / rect.height) * 14 + 'deg'
    );
  }
  /* Das Pack und die Karten teilen sich den Mittelpunkt. Die Rückseiten
     bleiben sichtbar, bis die persönlichen Motive geladen sind. */
  return (
    <div
      className={styles.stage}
      style={{ '--last-draw': lastDraw + 'ms' } as CSSProperties}
      data-open={open}
      data-zoom={zoom}
    >
      <span
        id={descriptionId}
        className={styles.cardDescription}
        aria-live="polite"
        aria-atomic="true"
      >
        {open ? labels[index] : ''}
      </span>
      <div
        ref={fan}
        data-reward-fan=""
        className={styles.fan}
        role="group"
        aria-label="Must Eats"
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault();
            change(event.key === 'ArrowRight' ? 1 : -1);
          } else if (event.key === 'Escape' && zoom) {
            event.stopPropagation();
            setZoom(false);
          }
        }}
        onPointerDown={(event) => {
          if (event.target instanceof HTMLElement)
            event.target.setPointerCapture?.(event.pointerId);
          moved.current = false;
          start.current = event.clientX;
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
        onPointerUp={(event) => {
          if (start.current === null) return;
          const dx = event.clientX - start.current;
          start.current = null;
          if (Math.abs(dx) > 32) {
            moved.current = true;
            change(dx < 0 ? 1 : -1);
          }
        }}
      >
        {faces.map((src, i) => {
          const offset = (i - index + count) % count;
          const role =
            offset === 0
              ? 'front'
              : offset === 1
                ? 'right'
                : offset === count - 1
                  ? 'left'
                  : 'stack';
          const front = role === 'front';
          const hidden = role === 'stack' || !open;
          const action = front
            ? zoom
              ? en
                ? 'Zoom out'
                : 'Verkleinern'
              : en
                ? 'Zoom in'
                : 'Vergrößern'
            : role === 'left'
              ? en
                ? 'Previous card'
                : 'Vorherige Karte'
              : en
                ? 'Next card'
                : 'Nächste Karte';
          return (
            <button
              key={i}
              type="button"
              className={styles.card}
              data-position={role}
              aria-label={action}
              aria-describedby={open && front && labels[i] ? descriptionId : undefined}
              aria-hidden={hidden}
              disabled={hidden}
              onClick={(event) => {
                if (event.detail && moved.current) return;
                if (front) setZoom(!zoom);
                else {
                  change(role === 'left' ? -1 : 1);
                  event.currentTarget.focus({ preventScroll: true });
                }
              }}
            >
              <span className={styles.flip}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src ?? BACK}
                  alt=""
                  draggable={false}
                  fetchPriority={hidden && role === 'stack' ? 'low' : 'auto'}
                  onError={(event) => {
                    if (event.currentTarget.getAttribute('src') !== BACK)
                      event.currentTarget.src = BACK;
                  }}
                />
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className={styles.pack}
        data-starter-wrapper=""
        title={label}
        disabled={open}
        aria-hidden="true"
        tabIndex={-1}
        onClick={onOpen}
        onPointerMove={lean}
        onPointerLeave={(event) => event.currentTarget.removeAttribute('style')}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={PACK} alt="" fetchPriority="high" decoding="sync" draggable={false} />
        <span className={styles.seal} />
      </button>
    </div>
  );
}

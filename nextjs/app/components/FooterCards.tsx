'use client';

import { useEffect, useRef, type PointerEvent, type KeyboardEvent } from 'react';
import { useLocale } from 'next-intl';
import Image from './SiteImage';
import { whileVisible } from './whileVisible';
import type { HomeCard } from './homeCardArt';
import styles from './FooterCards.module.css';

type Drag = {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

function place(card: HTMLButtonElement, x: number, y: number) {
  // Keep a grip on the top of each card when it slides behind the wordmark.
  card.setAttribute('data-placed', '');
  card.style.left = `${Math.min(87, Math.max(13, x))}%`;
  card.style.top = `${Math.min(50, Math.max(14, y))}%`;
}

function LooseCard({ card, en, raise }: { card: HomeCard; en: boolean; raise: () => number }) {
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);

  function grab(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const node = event.currentTarget;
    // Start from the visible center, including a partially raised card.
    const { left, top, width, height } = node.parentElement!.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    moved.current = false;
    node.removeAttribute('data-slide');
    node.setPointerCapture(event.pointerId);
    node.style.zIndex = String(raise());
    drag.current = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: rect.left + rect.width / 2 - left,
      y: rect.top + rect.height / 2 - top,
      width, height,
    };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.startX;
    const dy = event.clientY - start.startY;
    if (!moved.current && Math.hypot(dx, dy) < 4) return;
    moved.current = true;
    place(event.currentTarget, 100 * (start.x + dx) / start.width, 100 * (start.y + dy) / start.height);
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const node = event.currentTarget;
    const step = event.shiftKey ? 10 : 4;
    const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    const board = node.parentElement!;
    place(node, 100 * node.offsetLeft / board.clientWidth + dx, 100 * node.offsetTop / board.clientHeight + dy);
    node.style.zIndex = String(raise());
  }

  return (
    <button
      type="button"
      data-loose=""
      className={styles.card}
      aria-label={en ? `Move card, ${card.dish}` : `Karte verschieben, ${card.dish}`}
      onFocus={event => { event.currentTarget.style.zIndex = String(raise()); }}
      onPointerDown={grab}
      onPointerMove={move}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={keyboard}
      onClick={event => {
        if (event.detail && moved.current) return;
        const node = event.currentTarget;
        node.style.zIndex = String(raise());
        node.setAttribute('data-slide', '');
        if (!node.style.left) {
          place(node, 100 - 100 * node.offsetLeft / node.parentElement!.clientWidth, 40);
        } else {
          node.removeAttribute('data-placed');
          node.style.removeProperty('left');
          node.style.removeProperty('top');
        }
      }}
    >
      <Image src={card.src} alt="" draggable={false} width={760} height={1044}
        loading="lazy" sizes="(max-width: 767px) 17vw, (min-width: 1800px) 190px, 11vw" />
    </button>
  );
}

export default function FooterCards({ cards }: { cards: HomeCard[] }) {
  const en = useLocale() === 'en';
  const board = useRef<HTMLDivElement>(null);
  const layer = useRef(1);

  useEffect(() => {
    const node = board.current;
    if (!node || !window.matchMedia || typeof IntersectionObserver === 'undefined') return;
    const brand = node.parentElement!;
    const footer = node.closest('footer')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let target = 0;
    let progress = 0;
    let frame = 0;
    let last = 0;

    // Follow gentle scrolls closely. On a flick, keep the three draws distinct
    // and let the last few millimetres settle without a sudden stop.
    const follow = (now: number) => {
      const dt = Math.max(0, Math.min(64, now - last));
      last = now;
      const gap = target - progress;
      const step = Math.min(Math.abs(gap) * (1 - Math.exp(-dt / 125)), dt / (gap > 0 ? 1480 : 830));
      progress = Math.abs(gap) < .002 ? target : progress + Math.sign(gap) * step;
      node.style.setProperty('--spread', String(progress));
      frame = progress === target ? 0 : requestAnimationFrame(follow);
    };
    const settle = (value: number) => {
      cancelAnimationFrame(frame);
      frame = 0;
      progress = value;
      node.style.setProperty('--spread', String(progress));
    };
    const stop = whileVisible(node, () => {
      const { top, height } = node.getBoundingClientRect();
      const entered = window.innerHeight - top;
      // Leave space for the logo first, then use the available footer height.
      const logoEnd = Math.min(height * .85, window.innerHeight * .52);
      const cardsEnd = Math.min(footer.getBoundingClientRect().bottom - top - 24, window.innerHeight * .96);
      const remaining = Math.min(1, Math.max(0, 1 - entered / logoEnd));
      target = Math.min(1, Math.max(0, (entered - logoEnd) / (cardsEnd - logoEnd)));
      brand.style.setProperty('--logo-lift', `${remaining * 65}%`);
      if (reduced.matches) return settle(target);
      if (frame || progress === target) return;
      last = performance.now();
      frame = requestAnimationFrame(follow);
    }, entry => {
      // A fling can skip the last scroll frame. Re-enter from the correct edge.
      settle(entry.boundingClientRect.bottom <= 0 ? 1 : 0);
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, []);

  const spread = cards.length >= 5 ? [cards[2], cards[0], cards[4]] : cards.slice(0, 3);
  return (
    <div ref={board} className={styles.board}>
      {spread.map(card => (
        <LooseCard key={card.id} card={card} en={en} raise={() => ++layer.current} />
      ))}
    </div>
  );
}

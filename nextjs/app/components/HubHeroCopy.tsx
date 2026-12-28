'use client';

import { useRef, useState, type PointerEvent } from 'react';
import type { HomeRecommendation } from '@/lib/map/initial-surface-data';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import HeroRemy from './HeroRemy';
import MapIntentLink from './MapIntentLink';
import SiteImage from './SiteImage';
import styles from './HubSection.module.css';

const SIZES = '(max-width: 767px) 48vw, min(25vw, 330px)';

type HeroCard = HomeRecommendation & { preview?: string };

function CardImage({ card, front }: { card: HeroCard; front: boolean }) {
  const props = {
    width: 720, height: 990, draggable: false, sizes: SIZES,
    loading: 'eager', fetchPriority: front ? 'high' : 'auto',
  } as const;
  if (card.preview) {
    return <SiteImage {...props} src={card.image} alt="" style={{ backgroundImage: `url("${card.preview}")` }} />;
  }
  // Die Bildroute liefert das freigegebene Motiv in der passenden Größe.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt="" src={mustEatCardSrc(card.image, 440)} srcSet={mustEatCardSrcSet(card.image)} />
  );
}

interface Props {
  locale: 'de' | 'en';
  cards: HeroCard[];
}

export default function HubHeroCopy({ locale, cards }: Props) {
  const de = locale === 'de';
  const [selected, setSelected] = useState(cards.length === 3 ? 1 : 0);
  const current = cards[selected] ? selected : 0;
  const card = cards[current];
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);

  function beginSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    swiped.current = false;
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    // Auf dem getroffenen Knopf bleiben, damit ein kurzer Tipp dessen Klick auslöst.
    if (event.target instanceof Element && event.target.hasPointerCapture(event.pointerId) === false) {
      event.target.setPointerCapture(event.pointerId);
    }
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    if (start.current?.id !== event.pointerId) return;
    const dx = event.clientX - start.current.x;
    const dy = event.clientY - start.current.y;
    start.current = null;
    swiped.current = Math.hypot(dx, dy) > 10;
    if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy)) {
      setSelected((current + (dx < 0 ? 1 : -1) + cards.length) % cards.length);
    }
  }

  return (
    <div className={styles.heroCopy}>
      <div className={styles.heroBrandGroup}>
        <span className={styles.heroMark} data-hero-mark="" role="img" aria-label="Eat This" />
        <h1 className={styles.heroHeadline}>
          <span className={styles.heroAccessible}>We tell you what to eat</span>
          <span className={styles.heroSlogan} aria-hidden="true" />
        </h1>
      </div>
      <div className={styles.heroArt}>
        <div className={styles.heroFan}>
          <HeroRemy locale={locale} />
          {card && (
            <div className={styles.heroDeck} role="group" aria-label="Must Eats"
              onPointerDown={beginSwipe} onPointerUp={finishSwipe} onPointerCancel={() => { start.current = null; }}>
              {cards.map((item, index) => {
                const front = index === current;
                const position = front ? styles.heroCardFront
                  : index === (current + 1) % cards.length ? styles.heroCardRight : styles.heroCardLeft;
                return (
                  <button type="button" key={item.id} className={`${styles.heroCard} ${position}`}
                    data-hero-card={item.id} aria-pressed={front}
                    aria-label={`${item.dish} · ${item.spot}`}
                    onClick={event => {
                      if (!swiped.current || event.detail === 0) setSelected(index);
                    }}>
                    <span className={styles.heroFace}><CardImage card={item} front={front} /></span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <div className={styles.heroActions} data-hero-actions="">
        {cards.length > 1 && (
          <div className={styles.heroDots}>
            {cards.map((item, index) => (
              <button type="button" key={item.id} aria-pressed={index === current}
                aria-label={`${de ? 'Karte' : 'Card'} ${index + 1} · ${item.dish}`}
                onClick={() => setSelected(index)} />
            ))}
          </div>
        )}
        {card && (
          <div aria-live="polite" aria-atomic="true" className={styles.heroSummary}>
            <h2>{card.dish}</h2>
            <p>{card.spot}</p>
            {card.description && <p className={styles.heroDescription}>{card.description}</p>}
          </div>
        )}
        <MapIntentLink href={card ? `/map?me=${encodeURIComponent(card.id)}` : '/map'} className="et-btn et-btn-lg">
          {card ? (de ? 'Auf der Map ansehen' : 'View on the map') : (de ? 'Map öffnen' : 'Explore the map')}
        </MapIntentLink>
      </div>
    </div>
  );
}

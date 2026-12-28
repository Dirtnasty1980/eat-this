'use client';

import { useHeroFan } from './useHeroFan';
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
  const srcSet = mustEatCardSrcSet(card.image);
  if (!srcSet) {
    return <SiteImage {...props} src={card.image} alt="" style={card.preview ? { backgroundImage: `url("${card.preview}")` } : undefined} />;
  }
  // Die Bildroute liefert das freigegebene Motiv in der passenden Größe.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt="" src={mustEatCardSrc(card.image, 440)} srcSet={srcSet} />
  );
}

interface Props {
  locale: 'de' | 'en';
  cards: HeroCard[];
}

export default function HubHeroCopy({ locale, cards }: Props) {
  const de = locale === 'de';
  const { current, started, changed, selectFromSlider, cardProps, deckProps } = useHeroFan(cards.length);
  const card = cards[current];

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
            <div className={styles.heroDeck} data-hero-deck="" role="group" aria-label="Must Eats" {...deckProps}>
              {cards.map((item, index) => {
                const props = cardProps(index, item.id);
                const front = index === current;
                return (
                  <button type="button" key={item.id} className={styles.heroCard} {...props}
                    aria-pressed={front}
                    aria-label={`${item.dish} · ${item.spot}`}>
                    <span className={styles.heroFace} data-dish={item.preview ? undefined : item.dish}>
                      {(props['data-hero-card'] || started) && <CardImage card={item} front={front} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <div className={styles.heroActions} data-hero-actions="">
        {cards.length > 1 && (
          <div className={styles.heroProgress}>
            <input type="range" min={1} max={cards.length} value={current + 1}
              aria-label={de ? 'Must Eat auswählen' : 'Choose a Must Eat'}
              aria-valuetext={`${current + 1} ${de ? 'von' : 'of'} ${cards.length} · ${card.dish}`}
              onChange={event => selectFromSlider(event.currentTarget.valueAsNumber - 1)} />
            <span aria-hidden="true">
              {String(current + 1).padStart(2, '0')} / {String(cards.length).padStart(2, '0')}
            </span>
          </div>
        )}
        {card && (
          <div aria-live="polite" aria-atomic="true" className={styles.heroSummary}>
            <div key={card.id} data-changed={changed || undefined}>
              <h2 data-long={card.dish.length > 19 || undefined}>{card.dish}</h2>
              <p>{card.spot}</p>
              {card.description && <p className={styles.heroDescription}>{card.description}</p>}
            </div>
          </div>
        )}
        <MapIntentLink href={card ? `/map?me=${encodeURIComponent(card.id)}` : '/map'} className="et-btn et-btn-lg">
          {card ? (de ? 'Auf der Map ansehen' : 'View on the map') : (de ? 'Map öffnen' : 'Explore the map')}
        </MapIntentLink>
      </div>
    </div>
  );
}

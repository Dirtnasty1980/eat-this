'use client';

import { Link } from '@/i18n/navigation';
import { useHeroFan } from './useHeroFan';
import type { HomeRecommendation } from '@/lib/map/initial-surface-data';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import HeroGrip from './HeroGrip';
import HeroRemy from './HeroRemy';
import MapIntentLink from './MapIntentLink';
import SiteImage from './SiteImage';
import styles from './HubSection.module.css';

const SIZES = '(max-width: 767px) 59vw, min(31vw, 400px)';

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
  const { current, started, cardProps, deckProps } = useHeroFan(cards.length);
  const card = cards[current];
  const hasFan = cards.length >= 3;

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
          <HeroRemy locale={locale} fan={hasFan} />
          {card && (
            <div className={styles.heroDeck} data-hero-deck="" role="group" aria-label="Must Eats" {...deckProps}>
              {cards.map((item, index) => {
                const props = cardProps(index, item.id);
                const front = index === current;
                const name = `${item.dish} · ${item.spot}`;
                return (
                  <div key={item.id} className={styles.heroCard} style={props.style}
                    data-hero-card={props['data-hero-card']} aria-current={front ? 'true' : undefined}>
                    {front ? (
                      <Link href={item.mapHref} prefetch={false} draggable={false}
                        className={styles.heroTarget} aria-label={name} {...props.events} />
                    ) : (
                      <button type="button" className={styles.heroTarget} {...props.events}
                        aria-label={`${name} – ${de ? 'auswählen' : 'select'}`} />
                    )}
                    <span className={styles.heroFace} data-dish={item.preview ? undefined : item.dish}>
                      {(props['data-hero-card'] || started) && <CardImage card={item} front={front} />}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {hasFan && (
            <>
              <HeroGrip side="left" />
              <HeroGrip side="right" />
            </>
          )}
        </div>
      </div>
      <div className={styles.heroActions} data-hero-actions="">
        {card && (
          <div aria-live="polite" aria-atomic="true" className={styles.heroSummary}>
            {cards.map((item, index) => {
              const active = index === current;
              const Title = active ? 'h2' : 'span';
              return (
                <div key={item.id} aria-hidden={!active}>
                  <Title className={styles.heroDish} data-long={item.dish.length > 19 || undefined}>{item.dish}</Title>
                  <p>{item.spot}</p>
                  {item.description && <p className={styles.heroDescription}>{item.description}</p>}
                </div>
              );
            })}
          </div>
        )}
        <MapIntentLink href={card?.mapHref ?? '/map'} className="et-btn et-btn-lg">
          {card ? (de ? 'Auf der Map ansehen' : 'View on the map') : (de ? 'Map öffnen' : 'Explore the map')}
        </MapIntentLink>
      </div>
    </div>
  );
}

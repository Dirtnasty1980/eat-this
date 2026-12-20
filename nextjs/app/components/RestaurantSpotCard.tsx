import type { RestaurantRecommendation } from '@/lib/types';
import { normalizeName } from '@/lib/normalizeName';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { sanityImagePosition, sanitySrcSet } from '@/lib/sanity-image-presets';
import { formatMapPriceLabel } from './map/restaurantDetail.helpers';
import Link from './MapIntentLink';
import styles from './RestaurantSpotCard.module.css';

interface Props {
  spot: Omit<RestaurantRecommendation, '_id'> & { district?: string };
  locale: 'de' | 'en';
  photoAlt?: string;
  variant: 'article' | 'recommendation';
}

export default function RestaurantSpotCard({ spot, locale, photoAlt = '', variant }: Props) {
  const Name = variant === 'recommendation' ? 'h3' : 'span';
  const price = formatMapPriceLabel(spot, locale);
  const cuisine = spot.cuisineType && localizedCuisine(spot.cuisineType, locale);
  const meta = [!price && spot.district, cuisine].filter(Boolean).join(' · ');
  return (
    <Link className={styles.spot} href={`/restaurant/${spot.slug}`} data-spot-card="">
      {spot.photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.photo}
          src={spot.photo}
          srcSet={sanitySrcSet(spot.photo, [320, 480, 640, 960, 1440])}
          sizes="(max-width: 520px) calc(100vw - 32px), 480px"
          style={{ objectPosition: sanityImagePosition(spot.photo) }}
          alt={photoAlt}
          loading="lazy"
          decoding="async"
        />
      )}
      <div className={styles.caption}>
        {variant === 'article' && <span className={`et-label ${styles.spotLabel}`}>Spot.</span>}
        <Name className={styles.name}>{normalizeName(spot.name)}</Name>
        {(meta || price) && (
          <span className={styles.meta}>
            {meta}{meta && price && ' · '}{price && <span className={styles.price}>{price}</span>}
          </span>
        )}
        {spot.mustEatCount > 0 && (
          <span className={styles.cards}>
            {Array.from({ length: Math.min(spot.mustEatCount, 3) }, (_, index) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={index} src="/pics/card-back-360.webp?v=20261104"
                alt={index === 0 ? (locale === 'de' ? 'Must-Eat-Karte' : 'Must Eat card') : ''}
                loading="lazy" decoding="async" />
            ))}
          </span>
        )}
      </div>
    </Link>
  );
}

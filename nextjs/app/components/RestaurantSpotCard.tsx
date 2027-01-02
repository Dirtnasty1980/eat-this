import type { ReactNode } from 'react';
import type { RestaurantCard } from '@/lib/types';
import { normalizeName, spotTitle } from '@/lib/normalizeName';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { sanityCroppedSources, sanityImagePosition, sanitySrcSet } from '@/lib/sanity-image-presets';
import { formatPriceLabel } from './map/restaurantDetail.helpers';
import MapIntentLink from './MapIntentLink';
import SpotLink from './SpotLink';
import styles from './RestaurantSpotCard.module.css';

const HUB_WIDTHS = [320, 400, 540, 640, 750, 828, 960, 1320];

type Spot = Pick<RestaurantCard, 'name' | 'slug' | 'photo' | 'district' | 'priceRange' | 'cuisineType' | 'mustEatCount'>;

interface Props {
  spot: Spot;
  spotHref?: string;
  locale: 'de' | 'en';
  variant?: 'standard' | 'featured' | 'directory' | 'nearby' | 'article';
  districtDirectory?: boolean;
  description?: string;
  tip?: string;
  photoAlt?: string;
  cardLink?: ReactNode;
  heart?: ReactNode;
  mapLink?: { href: string; label?: string; onSelect?: () => void };
  photoProps?: { loading?: 'eager' | 'lazy'; fetchPriority?: 'high' | 'auto'; srcSet?: string; sizes: string; onError?: () => void };
  priceLabel?: string;
  distance?: string;
  status?: ReactNode;
}

export default function RestaurantSpotCard({
  spot, spotHref, locale, variant = 'standard', description, tip, photoAlt = '', cardLink,
  heart, mapLink, photoProps, priceLabel, distance, status, districtDirectory,
}: Props) {
  const { name, slug, photo, district } = spot;
  const href = spotHref ?? `/restaurant/${slug}`;
  const price = priceLabel ?? formatPriceLabel(spot, locale);
  const cuisine = spot.cuisineType && localizedCuisine(spot.cuisineType, locale);

  const featured = variant === 'featured';
  const directory = variant === 'directory';
  const nearby = variant === 'nearby';
  const article = variant === 'article';
  const hub = featured || directory || nearby;
  const onPhoto = nearby || article;
  const Name = hub ? 'h3' : 'span';
  const details = hub || article ? [district, cuisine].filter(Boolean).join(' · ') : cuisine;
  const count = directory || onPhoto ? 0 : Math.min(3, spot.mustEatCount ?? 0);
  const showMedia = Boolean(photo || featured || nearby || article);
  // Bei ALL IN. liegt der Burger im unteren Bilddrittel. Ein redaktioneller Ausschnitt hat Vorrang.
  const source = directory && photo?.includes('/cf5bc2fdb2744f370450536d5f7cbc75db6eb7ed-') && !/[?&](rect|fp-[xy])=/.test(photo)
    ? photo + (photo.includes('?') ? '&' : '?') + 'fp-y=0.675'
    : photo;
  const crop = source && hub
    ? sanityCroppedSources(source, HUB_WIDTHS, directory ? 2.08 : 4 / 3, 75)
    : undefined;
  const mobileCrop = districtDirectory && source
    ? sanityCroppedSources(source, HUB_WIDTHS, 4 / 3, 75)
    : undefined;
  const image = photo && (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={styles.photo} alt={photoAlt} src={crop?.src ?? photo}
      srcSet={crop?.srcSet ?? sanitySrcSet(photo, [320, 480, 640, 960, 1440])}
      sizes={nearby ? '(max-width: 580px) 94vw, (max-width: 767px) 540px, 360px'
        : article ? '(max-width: 800px) 94vw, 768px'
        : directory ? '(max-width: 899px) calc(100vw - 40px), (max-width: 1480px) 46vw, 678px'
        : '(max-width: 520px) calc(100vw - 32px), 480px'}
      style={{ objectPosition: sanityImagePosition(photo) }}
      loading="lazy" decoding="async" {...photoProps} />
  );
  const content = (
    <>
      {mobileCrop ? (
        <picture data-spot-photo="">
          <source
            media="(max-width: 767.98px), (pointer: coarse) and (max-width: 1023.98px) and (max-height: 500px)"
            srcSet={mobileCrop.srcSet}
            sizes="(min-width: 768px) 31vw, (orientation: landscape) and (max-height: 500px) 46vw, 92vw"
          />
          {image}
        </picture>
      ) : hub && showMedia ? (
        <span data-spot-photo="">
          {image || <span className={styles.initial} aria-hidden="true">{normalizeName(name).charAt(0)}</span>}
        </span>
      ) : image || (article && <span className={styles.initial} aria-hidden="true">{normalizeName(name).charAt(0)}</span>)}
      {status}
      <div className={styles.caption}>
        <Name className={styles.name}>
          {hub ? (
            <SpotLink href={href} className={showMedia ? 'et-label' : undefined}>{spotTitle(name)}</SpotLink>
          ) : article ? <span className="et-label">{spotTitle(name)}</span> : spotTitle(name)}
        </Name>
        {!hub && !article && district && <span className={styles.meta}>{district}</span>}
        {(details || price || distance) && (
          <span className={onPhoto ? `et-label et-label-paper ${styles.meta}` : styles.meta}>
            {details}{details && price && ' · '}{price && <span className={styles.price}>{price}</span>}
            {distance && <>{(details || price) && ' · '}{distance}</>}
          </span>
        )}
      </div>
      {description && <p className={styles.description}>{description}</p>}
      {tip && <p className={styles.description}><strong>{tip}</strong></p>}
      {!cardLink && count > 0 && (
        <span className={styles.cards} data-spot-backs="">
          {Array.from({ length: count }, (_, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={index} src="/pics/card-back-360.webp?v=20261104"
              alt={index === 0 ? (locale === 'de' ? 'Must-Eat-Karte' : 'Must Eat card') : ''}
              loading="lazy" decoding="async" />
          ))}
          <em className="et-label-must-eat">{count > 1 ? 'Must Eats.' : 'Must Eat.'}</em>
        </span>
      )}
    </>
  );

  return (
    <div className={styles.frame} data-spot-variant={variant}
      data-cards={count} data-media={showMedia ? '' : undefined}>
      {hub ? <div className={styles.spot}>{content}</div> : (
        <MapIntentLink className={styles.spot} data-spot-card=""
          href={mapLink?.href ?? href} aria-label={mapLink?.label} onClick={mapLink?.onSelect}
          rel={mapLink ? 'nofollow' : undefined}>
          {content}
        </MapIntentLink>
      )}
      {cardLink}
      {heart && <div className={styles.heart}>{heart}</div>}
    </div>
  );
}

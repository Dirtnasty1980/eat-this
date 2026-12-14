import Link from './MapIntentLink';
import BerlinDistrictMap from './BerlinDistrictMap';
import RestaurantArtwork from './RestaurantArtwork';
import CategoryPackLink from './CategoryPackLink';
import Image from './SiteImage';
import { categoryArt } from '@/lib/categoryArt';
import { localizedCategoryName } from '@/lib/categories';
import type { CategoryRef, RestaurantCard } from '@/lib/types';
import { distanceKm, distanceLabel, type LatLng } from '@/lib/buddy/geo';
import { PinIcon } from './map/icons';
import { normalizeName } from '@/lib/normalizeName';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { sanityImagePosition, sanitySrcSet } from '@/lib/sanity-image-presets';
import { formatPriceLabel } from './map/restaurantDetail.helpers';
import styles from './RestaurantDiscovery.module.css';

export function RestaurantCategories({ categories, locale }: {
  categories: CategoryRef[];
  locale: 'de' | 'en';
}) {
  if (!categories.length) return null;
  const de = locale === 'de';
  const single = categories.length === 1;
  const heading = de
    ? (single ? 'Mehr in dieser Kategorie' : 'Mehr in diesen Kategorien')
    : (single ? 'More in this category' : 'More in these categories');
  return (
    <nav className={styles.discovery} aria-label={de ? 'Kategorien dieses Spots' : 'Categories of this spot'}>
      <h2 className={styles.heading}>{heading}</h2>
      <ul className={styles.packs}>
        {categories.map(category => {
          const art = categoryArt(category.slug);
          const name = localizedCategoryName(category, locale);
          return (
            <li key={category.slug}>
              <CategoryPackLink slug={category.slug}>
                {art ? (
                  <RestaurantArtwork>
                    <Image src={art} alt={name} width={550} height={813}
                      sizes={single ? '160px' : '(max-width: 600px) 25vw, 144px'} />
                  </RestaurantArtwork>
                ) : name}
              </CategoryPackLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function RestaurantDiscovery({
  siblings,
  district,
  districtSlug,
  origin,
  locale,
}: {
  siblings: RestaurantCard[];
  district: string | null;
  districtSlug?: string;
  origin: LatLng;
  locale: 'de' | 'en';
}) {
  if (!district || (!siblings.length && !districtSlug)) return null;
  const de = locale === 'de';
  const heading = de ? `Mehr in ${district}` : `More in ${district}`;
  const recommendations = siblings.map(spot => {
    const { lat, lng } = spot;
    const km = lat != null && lng != null && [lat, lng, origin.lat, origin.lng].every(Number.isFinite)
      ? distanceKm(origin, { lat, lng })
      : null;
    return { spot, km };
  }).sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
  return (
    <section className={styles.discovery} aria-labelledby="discovery-next">
      <h2 id="discovery-next" className={styles.heading} aria-label={heading}>
        {heading}
      </h2>
      {recommendations.length > 0 && (
        <ul className={styles.spots}>
          {recommendations.map(({ spot, km }) => {
            const meta = [
              spot.cuisineType && localizedCuisine(spot.cuisineType, locale),
              formatPriceLabel(spot, locale),
              km != null && distanceLabel(Math.round(km * 100) / 100, locale),
            ].filter(Boolean).join(' · ');
            return (
              <li key={spot._id}>
                <Link className={styles.spot} href={`/restaurant/${spot.slug}`}>
                  <span>
                    <span className={styles.name}>{normalizeName(spot.name)}</span>
                    {meta && <span className={styles.meta}>{meta}</span>}
                  </span>
                  {spot.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={spot.photo}
                      srcSet={sanitySrcSet(spot.photo, [240, 320, 480, 560, 840])}
                      sizes="(max-width: 437px) 64vw, 280px"
                      style={{ objectPosition: sanityImagePosition(spot.photo) }}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {districtSlug && (
        <Link
          className={styles.mapLink}
          href={`/map?bezirk=${encodeURIComponent(districtSlug)}`}
          rel="nofollow"
        >
          <RestaurantArtwork>
            <svg viewBox="0 0 640 550" aria-hidden="true">
              <BerlinDistrictMap activeSlug={districtSlug} location={origin} />
            </svg>
          </RestaurantArtwork>
          <span className="et-btn et-btn-sm et-btn-square">
            <PinIcon />
            {de ? 'Bezirk auf der Map' : 'District on the map'}
          </span>
        </Link>
      )}
    </section>
  );
}

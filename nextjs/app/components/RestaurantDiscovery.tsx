import Link from './MapIntentLink';
import BerlinDistrictMap from './BerlinDistrictMap';
import InViewArtwork from './InViewArtwork';
import CategoryPackLink from './CategoryPackLink';
import Image from './SiteImage';
import { categoryArt } from '@/lib/categoryArt';
import { localizedCategoryName } from '@/lib/categories';
import type { CategoryRef, RestaurantRecommendation } from '@/lib/types';
import type { LatLng } from '@/lib/buddy/geo';
import { PinIcon } from './map/icons';
import { normalizeName } from '@/lib/normalizeName';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { sanityImagePosition, sanitySrcSet } from '@/lib/sanity-image-presets';
import { formatMapPriceLabel } from './map/restaurantDetail.helpers';
import styles from './RestaurantDiscovery.module.css';
import sectionStyles from './RestaurantSection.module.css';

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
    <nav className={`${sectionStyles.band} ${styles.categories}`} aria-label={de ? 'Kategorien dieses Spots' : 'Categories of this spot'}>
      <h2 className={sectionStyles.heading}>{heading}</h2>
      <ul className={styles.packs}>
        {categories.map(category => {
          const art = categoryArt(category.slug);
          const name = localizedCategoryName(category, locale);
          return (
            <li key={category.slug}>
              <CategoryPackLink slug={category.slug}>
                {art ? (
                  <InViewArtwork>
                    <Image src={art} alt={name} width={550} height={813}
                      sizes="(max-width: 424px) 40vw, (max-width: 767px) 170px, 148px" />
                  </InViewArtwork>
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
  siblings: RestaurantRecommendation[];
  district: string | null;
  districtSlug?: string;
  origin: LatLng;
  locale: 'de' | 'en';
}) {
  if (!district || (!siblings.length && !districtSlug)) return null;
  const de = locale === 'de';
  const mapHeading = de ? 'Bezirk auf der Map' : 'District on the map';
  const heading = de ? `Mehr in ${district}` : `More in ${district}`;
  return (
    <section aria-labelledby="discovery-next">
      {siblings.length > 0 && (
        <div className={sectionStyles.band}>
          <h2 id="discovery-next" className={sectionStyles.heading}>{heading}</h2>
          <ul className={styles.spots}>
            {siblings.map(spot => {
              const meta = [
                spot.cuisineType && localizedCuisine(spot.cuisineType, locale),
                formatMapPriceLabel(spot, locale),
              ].filter(Boolean).join(' · ');
              return (
                <li key={spot._id}>
                  <Link className={styles.spot} href={`/restaurant/${spot.slug}`}>
                    {spot.photo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className={styles.photo}
                        src={spot.photo}
                        srcSet={sanitySrcSet(spot.photo, [320, 480, 640, 960, 1440])}
                        sizes="(max-width: 520px) calc(100vw - 40px), 480px"
                        style={{ objectPosition: sanityImagePosition(spot.photo) }}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                    <div className={styles.caption}>
                      <h3 className={styles.name}>{normalizeName(spot.name)}</h3>
                      {meta && <p className={styles.meta}>{meta}</p>}
                      <span className={styles.cards}>
                        {Array.from({ length: Math.min(spot.mustEatCount, 3) }, (_, index) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={index} src="/pics/card-back-360.webp?v=20261104"
                            alt={index === 0 ? (de ? 'Must-Eat-Karte' : 'Must Eat card') : ''}
                            loading="lazy" decoding="async" />
                        ))}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {districtSlug && (
        <div className={`${sectionStyles.band} ${styles.districtMap}`}>
          {siblings.length ? (
            <h3 className={sectionStyles.heading}>{mapHeading}</h3>
          ) : (
            <h2 id="discovery-next" className={sectionStyles.heading}>{mapHeading}</h2>
          )}
          <Link
            className={styles.mapLink}
            href={`/map?bezirk=${encodeURIComponent(districtSlug)}`}
            rel="nofollow"
          >
            <InViewArtwork>
              <svg viewBox="0 0 640 550" aria-hidden="true">
                <BerlinDistrictMap activeSlug={districtSlug} location={origin} />
              </svg>
            </InViewArtwork>
            <span className="et-btn et-btn-sm et-btn-square">
              <PinIcon />
              {de ? `${district} erkunden` : `Explore ${district}`}
            </span>
          </Link>
        </div>
      )}
    </section>
  );
}

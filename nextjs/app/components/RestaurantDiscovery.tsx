import RestaurantSpotCard from './RestaurantSpotCard';
import BerlinMapLink from './BerlinMapLink';
import InViewArtwork from './InViewArtwork';
import CategoryPackLink from './CategoryPackLink';
import Image from './SiteImage';
import { categoryArt } from '@/lib/categoryArt';
import { localizedCategoryName } from '@/lib/categories';
import type { CategoryRef, RestaurantRecommendation } from '@/lib/types';
import type { LatLng } from '@/lib/buddy/geo';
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
            {siblings.map(spot => (
              <li key={spot._id}>
                <RestaurantSpotCard spot={spot} locale={locale} heading />
              </li>
            ))}
          </ul>
        </div>
      )}
      {districtSlug && (
        <div className={`${sectionStyles.band} ${sectionStyles.districtMap}`}>
          {siblings.length ? (
            <h3 className={sectionStyles.heading}>{mapHeading}</h3>
          ) : (
            <h2 id="discovery-next" className={sectionStyles.heading}>{mapHeading}</h2>
          )}
          <BerlinMapLink
            activeSlug={districtSlug}
            location={origin}
            href={`/map?bezirk=${encodeURIComponent(districtSlug)}`}
            label={de ? `${district} erkunden` : `Explore ${district}`}
          />
        </div>
      )}
    </section>
  );
}

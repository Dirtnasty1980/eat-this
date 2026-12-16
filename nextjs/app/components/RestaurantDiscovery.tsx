import RestaurantSpotCard from './RestaurantSpotCard';
import BerlinMapLink from './BerlinMapLink';
import type { RestaurantRecommendation } from '@/lib/types';
import type { LatLng } from '@/lib/buddy/geo';
import styles from './RestaurantDiscovery.module.css';
import sectionStyles from './RestaurantSection.module.css';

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
            externalMap
            accent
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

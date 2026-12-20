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
  const heading = de ? `Mehr in ${district}` : `More in ${district}`;
  return (
    <>
      {siblings.length > 0 && (
        <section aria-labelledby="discovery-next" className={sectionStyles.band}>
          <h2 id="discovery-next" className={sectionStyles.heading}>{heading}</h2>
          <ul className={styles.spots}>
            {siblings.map(spot => (
              <li key={spot._id}>
                <RestaurantSpotCard spot={spot} locale={locale} variant="recommendation" />
              </li>
            ))}
          </ul>
        </section>
      )}
      {districtSlug && (
        <BerlinMapLink
          de={de}
          href={`/map?bezirk=${encodeURIComponent(districtSlug)}`}
          district={district}
          activeSlug={districtSlug}
          location={origin}
        />
      )}
    </>
  );
}

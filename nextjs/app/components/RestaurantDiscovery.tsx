import RestaurantRecommendations from './RestaurantRecommendations';
import BerlinMapLink from './BerlinMapLink';
import type { RestaurantRecommendation } from '@/lib/types';
import type { LatLng } from '@/lib/buddy/geo';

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
  return (
    <>
      <RestaurantRecommendations
        variant="nearby"
        heading={de ? `Entdecke ${district}` : `Explore ${district}`}
        spots={siblings}
        href={districtSlug ? `/bezirk/${districtSlug}` : undefined}
        label={de ? `Alle Spots in ${district}` : `All spots in ${district}`}
        locale={locale}
      />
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

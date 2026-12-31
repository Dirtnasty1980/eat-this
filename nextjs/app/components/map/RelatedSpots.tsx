import { useMemo } from 'react';
import { Link } from '@/i18n/navigation';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { SPOT_MARKER } from '@/lib/map/spotMarker';
import { distanceLabel } from '@/lib/map/distance';
import { relatedHeading, relatedSpots } from '@/lib/map/relatedSpots';
import sanityImageLoader from '@/lib/sanityImageLoader';
import type { MapRestaurant } from '@/lib/types';
import { formatMapPriceLabel } from './restaurantDetail.helpers';
import styles from './RelatedSpots.module.css';

export interface RelatedNavigation {
  catalogue: MapRestaurant[];
  candidates?: MapRestaurant[];
  openAt?: Date | null;
  plannedTime?: string;
  open: (spot: MapRestaurant) => void;
  parent: string | null;
}

export default function RelatedSpots({ source, navigation, locale, clock }: {
  source: MapRestaurant;
  navigation: RelatedNavigation;
  locale: 'de' | 'en';
  clock: Date | null;
}) {
  const { catalogue, candidates, plannedTime } = navigation;
  const openAt = navigation.openAt ?? clock;
  const rows = useMemo(() => relatedSpots(source, catalogue, candidates, openAt), [source, catalogue, candidates, openAt]);
  const de = locale === 'de';
  if (!rows.length) return null;
  const heading = relatedHeading(rows, locale);
  function status(hours: string | null | undefined) {
    if (hours === undefined) return;
    if (hours === null) return de ? 'Öffnungszeiten unbekannt' : 'Hours unknown';
    const label = hours === 'closed' ? (de ? 'Geschlossen' : 'Closed') : (de ? 'Geöffnet' : 'Open');
    return plannedTime ? label + (de ? ' um ' : ' at ') + plannedTime.slice(11) : label;
  }
  return (
    <section className={styles.related} data-related-spots="">
      <h3>{heading}</h3>
      <ul>
        {rows.map(({ spot, distance, outsideFilters, hours }) => (
          <li key={spot._id}>
            <Link href={{ pathname: '/map', query: { r: spot.slug } }} prefetch={false}
              aria-description={(de ? 'Entfernung von ' : 'Distance from ') + source.name}
              data-related-mismatch={outsideFilters || hours === 'closed' || hours === null ? '' : undefined}
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                navigation.open(spot);
              }}>
              <img width="74" height="74" loading="lazy" alt="" data-placeholder={!spot.photo || undefined}
                src={spot.photo ? sanityImageLoader({ src: spot.photo, width: 200, quality: 75 }) : SPOT_MARKER} />
              <span>
                <strong>{spot.name}</strong>
                <span>{[spot.cuisineType && localizedCuisine(spot.cuisineType, locale), formatMapPriceLabel(spot, locale)].filter(Boolean).join(' · ')}</span>
                <span>{[distanceLabel(distance, locale), status(hours)].filter(Boolean).join(' · ')}</span>
                {outsideFilters && (
                  <span className={styles.deviation}>
                    {de ? 'Außerhalb deiner Filter' : 'Outside your filters'}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

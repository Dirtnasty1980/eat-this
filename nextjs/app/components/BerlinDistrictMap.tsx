import type { LatLng } from '@/lib/buddy/geo';
import geography from '@/lib/berlin-discovery-map.json';
import styles from './BerlinDistrictMap.module.css';

export default function BerlinDistrictMap({ activeSlug, location, external }: {
  activeSlug?: string; location?: LatLng; external?: boolean;
}) {
  const active = activeSlug && geography.regions.find(area => area.spotSlugs.includes(activeSlug));
  const { west, north, xScale, yScale } = geography.projection;
  return (
    <>
      {external ? (
        <>
          <use className={styles.silhouette} href="/berlin-districts.svg#outline" />
          <g className={styles.boundaries}>
            <use href="/berlin-districts.svg#boundaries" />
            {active && <use href={`/berlin-districts.svg#${active.slug}`} data-map-area={active.slug} data-active />}
          </g>
        </>
      ) : (
        <>
          <path className={styles.silhouette} d={geography.outline} pathLength="1" data-return-outline />
          <g className={styles.boundaries}>
            {geography.regions.map(area => (
              <path
                key={area.slug}
                d={area.path}
                data-map-area={area.slug}
                data-active={area === active || undefined}
              />
            ))}
          </g>
        </>
      )}
      {!active && location && (
        <circle
          className={styles.marker}
          cx={(location.lng - west) * xScale}
          cy={(north - location.lat) * yScale}
          r="12"
          data-map-area={activeSlug}
          data-active
        />
      )}
    </>
  );
}

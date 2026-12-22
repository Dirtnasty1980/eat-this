import { useEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import { Link } from '@/i18n/navigation';
import { medianPoint } from '@/lib/map/pitchedFit';
import { BERLIN_VIEW } from '@/lib/map/defaultView';
import { currentTheme, subscribeTheme, type Theme } from '@/lib/theme';
import { overviewAsset, openingPosition, centralOpening, COMPACT_OPENING_MEDIA } from '@/lib/map/cityOverview';
import type { MapRestaurant } from '@/lib/types';
import styles from './MapOverview.module.css';
import { SPOT_MARKER, SPOT_MARKER_SIZES, SPOT_MARKER_SOURCES } from '@/lib/map/spotMarker';
import { priceBucketOf } from '@/lib/map/priceBuckets';
import { berlinNow, isOpenAt } from '@/lib/map/openingHours';
import { MUST_EATS_CATEGORY } from '@/lib/map/mapFilterParams';
import pins from './MapMarkers.module.css';

// The async input script attaches only to the initial document. SPA
// navigation and cached history entries may already have the full controller.
export interface OpeningPlane extends HTMLDivElement {
  whenReleased?: (start: () => void) => void;
  takeCamera?: () => DOMRect | null;
  controlled?: boolean;
}

interface Props {
  initialTheme?: Theme;
  spots: MapRestaurant[];
  interactive: boolean;
  selected: MapRestaurant | null;
  onSelect: (spot: MapRestaurant) => void;
}

/** Geographic links keep the first city view usable while the map code downloads. */
export default function MapOpening({ spots, selected, interactive, onSelect, initialTheme = 'light' }: Props) {
  const plane = useRef<OpeningPlane>(null);
  useEffect(() => {
    const element = plane.current;
    return () => { element?.takeCamera?.(); };
  }, []);
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => initialTheme);
  const opening = useMemo(() => {
    const center = openingPosition(selected ?? medianPoint(spots) ?? { lng: BERLIN_VIEW.longitude, lat: BERLIN_VIEW.latitude });
    const available = selected ? [selected, ...spots.filter(s => s._id !== selected._id)] : spots;
    const candidates = available.map(spot => ({ spot, ...openingPosition(spot) }))
      .sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y));
    const links: typeof candidates = [];
    for (const candidate of candidates) {
      if (candidate.x < 0 || candidate.x > 100 || candidate.y < 0 || candidate.y > 100) continue;
      if (links.every(p => Math.hypot(p.x - candidate.x, p.y - candidate.y) > 1.8)) links.push(candidate);
      if (links.length === 16) break;
    }
    // Only the unhydrated document needs this small, projected public index.
    const now = berlinNow();
    const index = typeof window === 'undefined' && !selected ? JSON.stringify(candidates.map(({ spot, x, y }) => [
      spot.slug, spot.name, +x.toFixed(4), +y.toFixed(4),
      [...(spot.categories ?? []).map(c => c.slug), ...(spot.mustEatCount ? [MUST_EATS_CATEGORY] : [])],
      spot.bezirk?.name ?? spot.district, priceBucketOf(spot), +isOpenAt(spot, now),
    ])) : undefined;
    return { center, links, index };
  }, [spots, selected]);

  // The phone image spans x=960..1600 and y=800..1952 on the 2560px plane.
  // These camera bounds leave room for a 550×900 viewport, including the sheet.
  const central = centralOpening(opening.center);
  const compact = central && !selected;
  return <div className={styles.opening} data-opening-map="">
    <div ref={plane} suppressHydrationWarning className={styles.openingPlane} data-opening-plane=""
      data-must-class={pins.pinLogoHasMust} data-raster-theme={theme} data-phone-covered={interactive && central || undefined} data-compact={compact || undefined} style={{
      // Keep projected CSS coordinates identical across server and browser math libraries.
      '--camera-x': (opening.center.x / 100).toFixed(6), '--camera-y': (opening.center.y / 100).toFixed(6),
    } as CSSProperties}>
      <div className={styles.openingCity} aria-hidden="true" />
      <picture>
        {compact && <source media={COMPACT_OPENING_MEDIA} srcSet={overviewAsset(theme, 'opening-compact.webp')} />}
        <source media="(max-width: 599px)" srcSet={overviewAsset(theme, 'opening-phone.webp')} />
        <img className={styles.openingArt} src={overviewAsset(theme, 'opening.webp')} alt=""
          fetchPriority={compact ? 'auto' : 'high'} decoding="async" draggable={false} />
      </picture>
      {interactive && opening.links.map(({ spot, x, y }, index) => (
        <Link key={spot._id} href={{ pathname: '/map', query: { r: spot.slug } }} prefetch={false}
          aria-label={spot.name} data-opening-pin="" aria-current={spot._id === selected?._id ? 'location' : undefined}
          className={pins.pinLogo + (spot._id === selected?._id ? ' ' + pins.pinLogoActive : '') + (spot.mustEatCount ? ' ' + pins.pinLogoHasMust : '')}
          style={{ left: Number(x.toFixed(4)) + '%', top: Number(y.toFixed(4)) + '%' }} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onSelect(spot);
          }}>
          <img className={pins.pinLogoArt} src={SPOT_MARKER} srcSet={SPOT_MARKER_SOURCES} sizes={spot._id === selected?._id ? '67px' : SPOT_MARKER_SIZES} fetchPriority={index === 0 ? 'high' : undefined} alt="" width={228} height={254} draggable={false} />
          <span className={pins.spotName} data-spot-name="" aria-hidden="true">{spot.name}</span>
        </Link>
      ))}
      {/* Let the browser paint the artwork and native links before parsing the full pin index. */}
      {interactive && <div data-first-pins="" data-pin-index={opening.index} suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: '' }} />}
    </div>
  </div>;
}

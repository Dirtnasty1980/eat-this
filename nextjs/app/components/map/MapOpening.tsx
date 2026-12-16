import { useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import { Link } from '@/i18n/navigation';
import { medianPoint } from '@/lib/map/pitchedFit';
import { BERLIN_VIEW } from '@/lib/map/defaultView';
import { currentTheme, subscribeTheme, type Theme } from '@/lib/theme';
import { overviewAsset, openingPosition, centralOpening, COMPACT_OPENING_MEDIA } from '@/lib/map/cityOverview';
import type { MapRestaurant } from '@/lib/types';
import styles from './MapOverview.module.css';
import { SMALL_SPOT_MARKER, SPOT_MARKER, SPOT_MARKER_SIZES, SPOT_MARKER_SOURCES } from '@/lib/map/spotMarker';
import pins from './MapMarkers.module.css';

interface Props {
  initialTheme?: Theme;
  spots: MapRestaurant[];
  interactive: boolean;
  selected: MapRestaurant | null;
  onSelect: (spot: MapRestaurant) => void;
}

/** Geographic links keep the first city view usable while the map code downloads. */
export default function MapOpening({ spots, selected, interactive, onSelect, initialTheme = 'light' }: Props) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => initialTheme);
  const opening = useMemo(() => {
    const center = openingPosition(selected ?? medianPoint(spots) ?? { lng: BERLIN_VIEW.longitude, lat: BERLIN_VIEW.latitude });
    const available = selected ? [selected, ...spots.filter(s => s._id !== selected._id)] : spots;
    const candidates = available.map(spot => ({ spot, ...openingPosition(spot) }))
      .filter(p => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100)
      .sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y));
    const links: typeof candidates = [];
    for (const candidate of candidates) {
      if (links.every(p => Math.hypot(p.x - candidate.x, p.y - candidate.y) > 1.8)) links.push(candidate);
      if (links.length === 16) break;
    }
    return { center, links };
  }, [spots, selected]);

  const openingPinImage = process.env.NEXT_PUBLIC_OPENING_PIN_IMAGE;
  const firstPinSources = openingPinImage
    ? SPOT_MARKER_SOURCES.replace(SMALL_SPOT_MARKER, openingPinImage)
    : SPOT_MARKER_SOURCES;
  // The phone image spans x=960..1600 and y=800..1952 on the 2560px plane.
  // These camera bounds leave room for a 550×900 viewport, including the sheet.
  const central = centralOpening(opening.center);
  const compact = central && !selected;
  return <div className={styles.opening} data-opening-map="">
    <div className={styles.openingPlane} data-opening-plane="" data-raster-theme={theme} data-phone-covered={interactive && central || undefined} data-compact={compact || undefined} style={{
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
          <img className={pins.pinLogoArt} src={SPOT_MARKER} srcSet={index === 0 ? firstPinSources : SPOT_MARKER_SOURCES} sizes={spot._id === selected?._id ? '67px' : SPOT_MARKER_SIZES} fetchPriority={index === 0 ? 'high' : undefined} alt="" width={228} height={254} draggable={false} />
          <span className={pins.spotName} data-spot-name="" aria-hidden="true">{spot.name}</span>
        </Link>
      ))}
    </div>
  </div>;
}

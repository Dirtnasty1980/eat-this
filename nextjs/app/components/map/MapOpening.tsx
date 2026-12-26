import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { Link } from '@/i18n/navigation';
import { medianPoint } from '@/lib/map/pitchedFit';
import { BERLIN_VIEW } from '@/lib/map/defaultView';
import { overviewAsset, openingPosition, openingTiles, OVERVIEW_GRID, fitsPhoneArtwork, PHONE_VIEW, phoneArtwork } from '@/lib/map/cityOverview';
import type { MapRestaurant } from '@/lib/types';
import styles from './MapOverview.module.css';
import { SPOT_MARKER, SPOT_MARKER_SIZES, SPOT_MARKER_SOURCES } from '@/lib/map/spotMarker';
import { priceBucketOf } from '@/lib/map/priceBuckets';
import { berlinNow, isOpenAt } from '@/lib/map/openingHours';
import { MUST_EATS_CATEGORY } from '@/lib/map/mapFilterParams';
import pins from './MapMarkers.module.css';
import phoneLabels from '@/lib/map/phoneLabels.json';
import { overviewStations } from './overviewStations';

const percent = 100 / (OVERVIEW_GRID.tileSize * OVERVIEW_GRID.columns);
const phoneStyle = {
  left: PHONE_VIEW.left * percent + '%', top: PHONE_VIEW.top * percent + '%',
  width: PHONE_VIEW.width * percent + '%', height: PHONE_VIEW.height * percent + '%',
  '--light-phone': `url("${phoneArtwork('light')}")`,
  '--dark-phone': `url("${phoneArtwork('dark')}")`,
} as CSSProperties;

const stations = overviewStations(OVERVIEW_GRID.tileSize * OVERVIEW_GRID.columns);

// The async input script attaches only to the initial document. SPA
// navigation and cached history entries may already have the full controller.
export interface OpeningPlane extends HTMLDivElement {
  whenReleased?: (start: () => void) => void;
  takeCamera?: () => DOMRect | null;
  controlled?: boolean;
}

interface Props {
  spots: MapRestaurant[];
  interactive: boolean;
  selected: MapRestaurant | null;
  onSelect: (spot: MapRestaurant) => void;
}

/** Geographic links keep the first city view usable while the map code downloads. */
function MapOpening({ spots, selected, interactive, onSelect }: Props) {
  const plane = useRef<OpeningPlane>(null);
  useEffect(() => {
    const element = plane.current;
    return () => { element?.takeCamera?.(); };
  }, []);
  const opening = useMemo(() => {
    const center = openingPosition(selected ?? medianPoint(spots) ?? { lng: BERLIN_VIEW.longitude, lat: BERLIN_VIEW.latitude });
    const available = selected ? [selected, ...spots.filter(s => s._id !== selected._id)] : spots;
    const candidates = available.map(spot => ({ spot, ...openingPosition(spot) }))
      .sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y));
    const phone = !selected && fitsPhoneArtwork(center);
    const links: typeof candidates = [];
    for (const candidate of candidates) {
      if (candidate.x < 0 || candidate.x > 100 || candidate.y < 0 || candidate.y > 100) continue;
      // Include the complete phone viewport, including overlapping spots.
      // Their geographic stacking order is the same as in the live pane.
      if (!selected && Math.abs(center.x - candidate.x) < 20 && Math.abs(center.y - candidate.y) < 18) {
        links.push(candidate);
      } else if (links.length < 16 && links.every(p => Math.hypot(p.x - candidate.x, p.y - candidate.y) > 1.8)) {
        links.push(candidate);
      }
    }
    // Only the unhydrated document needs this small, projected public index.
    const now = berlinNow();
    const index = typeof window === 'undefined' && !selected ? JSON.stringify(candidates.map(({ spot, x, y }) => [
      spot.slug, spot.name, +x.toFixed(4), +y.toFixed(4),
      [...(spot.categories ?? []).map(c => c.slug), ...(spot.mustEatCount ? [MUST_EATS_CATEGORY] : [])],
      spot.bezirk?.name ?? spot.district, priceBucketOf(spot), +isOpenAt(spot, now),
    ])) : undefined;
    return { center, links, index, tiles: openingTiles(center), phone };
  }, [spots, selected]);

  return <div className={styles.opening} data-opening-map="">
    <div ref={plane} suppressHydrationWarning className={styles.openingPlane} data-opening-plane=""
      data-must-class={pins.pinLogoHasMust} style={{
      // Keep projected CSS coordinates identical across server and browser math libraries.
      '--camera-x': (opening.center.x / 100).toFixed(6), '--camera-y': (opening.center.y / 100).toFixed(6),
    } as CSSProperties}>
      {opening.phone && <div className={styles.phone} data-phone-artwork="" aria-hidden="true" style={phoneStyle} />}
      <div className={styles.openingTiles} data-opening-tiles="" aria-hidden="true" style={{
        gridTemplateColumns: `repeat(${OVERVIEW_GRID.columns}, 1fr)`,
        gridTemplateRows: `repeat(${OVERVIEW_GRID.rows}, 1fr)`,
      }}>
        {opening.tiles.map(({ file, col, row, outer, perimeter, outsidePhone }) => (
          <div key={file} data-tile={file} data-outer={outer || undefined}
            data-perimeter={perimeter || undefined} data-outside-phone={outsidePhone || undefined} style={{
            gridColumn: col + 1, gridRow: row + 1,
            '--light-tile': `url("${overviewAsset('light', file)}")`,
            '--dark-tile': `url("${overviewAsset('dark', file)}")`,
          } as CSSProperties} />
        ))}
      </div>
      {opening.phone && phoneLabels.map(({ name, x, y, kind, angle }) =>
        <span key={name} data-phone-label="" data-kind={kind} aria-hidden="true" className={styles.phoneLabel}
          style={{ left: x * percent + '%', top: y * percent + '%', rotate: angle + 'deg' }}>{name}</span>
      )}
      {interactive && !selected && stations.map(({ x, y, signs }) =>
        Math.abs(opening.center.x - x) <= 20 && Math.abs(opening.center.y - y) <= 18 &&
        <span key={x + ',' + y} aria-hidden="true" className={styles.station}
          style={{ left: x.toFixed(5) + '%', top: y.toFixed(5) + '%' }}>
          {[...signs].map(letter => <b key={letter} data-line={letter}>{letter}</b>)}
        </span>
      )}
      {interactive && opening.links.map(({ spot, x, y }, index) => (
        <Link key={spot._id} href={{ pathname: '/map', query: { r: spot.slug } }} prefetch={false}
          aria-label={spot.name} data-opening-pin="" aria-current={spot._id === selected?._id ? 'location' : undefined}
          className={pins.pinLogo + (spot._id === selected?._id ? ' ' + pins.pinLogoActive : '') + (spot.mustEatCount ? ' ' + pins.pinLogoHasMust : '')}
          style={{ left: Number(x.toFixed(4)) + '%', top: Number(y.toFixed(4)) + '%',
            '--pin-order': Math.round(y * 1000) } as CSSProperties} onClick={event => {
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
    {opening.phone && interactive && <canvas data-zoom-pins="" className={styles.zoomPins}
      hidden aria-hidden="true" suppressHydrationWarning />}
  </div>;
}

export default memo(MapOpening);

import type { StyleSpecification } from 'maplibre-gl';
import type { Theme } from '@/lib/theme';

// The raster CSS and the vector style must change revision together on a palette edit.
export const BASEMAP_REVISION = '20261222a';

export function overviewAsset(theme: Theme, file: string) {
  const revision = file === 'opening-compact.webp' ? BASEMAP_REVISION + '-small' : BASEMAP_REVISION;
  return '/basemap/overview/' + theme + '/' + file + '?v=' + revision;
}

export const OVERVIEW_GRID = { zoom: 12, x: 2198, y: 1341, columns: 5, rows: 5, tileSize: 512 };
// The central nine tiles cover the opening viewport at city scale.
export const OPENING_GRID = { x: OVERVIEW_GRID.x + 1, y: OVERVIEW_GRID.y + 1, size: 3 };

export function openingPosition({ lng, lat }: { lng: number; lat: number }) {
  const scale = 2 ** OVERVIEW_GRID.zoom;
  const x = (lng + 180) / 360 * scale;
  const y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * scale;
  return { x: (x - OVERVIEW_GRID.x) / OVERVIEW_GRID.columns * 100, y: (y - OVERVIEW_GRID.y) / OVERVIEW_GRID.rows * 100 };
}

// The preload scanner can see the full screen height before browser bars settle.
// Choose the same crop in the header, picture, CSS and Leaflet by width alone.
export const COMPACT_OPENING_MEDIA = '(max-width: 430px)';

export function centralOpening(center: { x: number; y: number }) {
  const size = OVERVIEW_GRID.columns * OVERVIEW_GRID.tileSize;
  const x = center.x * size / 100;
  const y = center.y * size / 100;
  return x >= 1240 && x <= 1320 && y >= 1295 && y <= 1340;
}

export const OVERVIEW_LAYER = 'berlin-overview';
export const OVERVIEW_BACKDROP = 'berlin-overview-backdrop';

export const MAP_ATTRIBUTION = '<a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';

export function tileLongitude(x: number) {
  return x / 2 ** OVERVIEW_GRID.zoom * 360 - 180;
}

export function tileLatitude(y: number) {
  return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** OVERVIEW_GRID.zoom))) * 180 / Math.PI;
}

export const overviewBounds: [number, number, number, number] = [
  tileLongitude(OVERVIEW_GRID.x), tileLatitude(OVERVIEW_GRID.y + OVERVIEW_GRID.rows),
  tileLongitude(OVERVIEW_GRID.x + OVERVIEW_GRID.columns), tileLatitude(OVERVIEW_GRID.y),
];

export function cityOverviewStyle(theme: Theme, origin: string, lightBacking = false): StyleSpecification {
  const tiles = origin + overviewAsset(theme, '{x}-{y}.webp');
  const bounds = overviewBounds;
  const [west, south, east, north] = bounds;
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      [OVERVIEW_BACKDROP]: {
        type: 'image', url: origin + overviewAsset(theme, 'city.webp'),
        coordinates: [[west, north], [east, north], [east, south], [west, south]],
      },
      [OVERVIEW_LAYER]: {
        type: 'raster', tileSize: OVERVIEW_GRID.tileSize,
        minzoom: OVERVIEW_GRID.zoom, maxzoom: OVERVIEW_GRID.zoom, bounds, tiles: [tiles],
        attribution: MAP_ATTRIBUTION,
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': theme === 'dark' ? '#191816' : '#eeeae3' } },
      { id: OVERVIEW_BACKDROP, type: 'raster', source: OVERVIEW_BACKDROP, ...(lightBacking ? {} : { maxzoom: OVERVIEW_GRID.zoom }),
        paint: { 'raster-fade-duration': 0 } },
      { id: OVERVIEW_LAYER, type: 'raster', source: OVERVIEW_LAYER, layout: { visibility: lightBacking ? 'none' : 'visible' }, paint: { 'raster-fade-duration': 0 } },
    ],
  };
}

/** Keep the existing tiles under incoming vectors until the detailed map is idle. */
export function addOverviewBacking(vector: StyleSpecification, overview: StyleSpecification): StyleSpecification {
  const [background, ...layers] = vector.layers;
  return { ...vector, sources: { ...overview.sources, ...vector.sources },
    layers: [background, ...overview.layers.slice(1), ...layers] };
}

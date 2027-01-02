import type { StyleSpecification } from 'maplibre-gl';
import type { Theme } from '@/lib/theme';

// The raster CSS and the vector style must change revision together on a palette edit.
export const BASEMAP_REVISION = '20261231a';

export function overviewAsset(theme: Theme, file: string) {
  return '/basemap/overview/' + theme + '/' + file + '?v=' + BASEMAP_REVISION;
}

// Leaflet's 256 CSS pixels at z13 cover half a MapLibre tile at z12.
export const OVERVIEW_GRID = { zoom: 13, x: 4396, y: 2682, columns: 10, rows: 10, tileSize: 256 };
export const OVERVIEW_RENDER_ZOOM = OVERVIEW_GRID.zoom - 1;
// One column of local vector tiles includes the phone viewport, the area
// behind browser chrome and a margin for the first pan.
export const PHONE_VIEW = { left: 1024, top: 784, width: 512, height: 912 };
export const PHONE_MEDIA = '(max-width: 430px) and (max-height: 940px) and (orientation: portrait)';
export function phoneArtwork(theme: Theme) {
  return '/basemap/overview/' + theme + '/phone-vector.svg.gz?v=20270102a';
}

export function fitsPhoneArtwork(center: { x: number; y: number }) {
  const scale = OVERVIEW_GRID.columns * OVERVIEW_GRID.tileSize / 100;
  const x = center.x * scale - PHONE_VIEW.left;
  const y = center.y * scale - PHONE_VIEW.top;
  return x >= 215 && x <= PHONE_VIEW.width - 215 && y >= 514 && y <= PHONE_VIEW.height - 310;
}

export function openingPosition({ lng, lat }: { lng: number; lat: number }) {
  const scale = 2 ** OVERVIEW_GRID.zoom;
  const x = (lng + 180) / 360 * scale;
  const y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * scale;
  return { x: (x - OVERVIEW_GRID.x) / OVERVIEW_GRID.columns * 100, y: (y - OVERVIEW_GRID.y) / OVERVIEW_GRID.rows * 100 };
}

// Two columns cover centred phones. Keep the rest of the
// plane available for a drag before the interactive map has mounted.
export function openingTiles(center: { x: number; y: number }) {
  const { columns, rows, tileSize, x, y } = OVERVIEW_GRID;
  const cx = center.x * columns / 100;
  const cy = center.y * rows / 100;
  const tiles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const dx = Math.abs(col + .5 - cx);
      const distance = Math.max(dx, Math.abs(row + .5 - cy));
      tiles.push({
        file: `${x + col}-${y + row}.webp`,
        col, row,
        outsideSingle: distance > 1.7,
        outer: distance > 2.5,
        perimeter: distance > 3.5,
        outsidePhone: dx * tileSize >= tileSize / 2 + 250,
      });
    }
  }
  return tiles;
}

export const STREET_MANIFEST = 'https://tiles.openfreemap.org/planet';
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
      // MapLibre resolves TileJSON alongside the worker and local artwork.
      // Street layers request actual vector tiles only at the destination.
      ...(lightBacking ? { carto: { type: 'vector' as const, url: STREET_MANIFEST } } : {}),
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
      { id: OVERVIEW_BACKDROP, type: 'raster', source: OVERVIEW_BACKDROP, ...(lightBacking ? {} : { maxzoom: OVERVIEW_RENDER_ZOOM }),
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

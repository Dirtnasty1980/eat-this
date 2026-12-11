import type { StyleSpecification } from 'maplibre-gl';
import type { Theme } from '@/lib/theme';

export const OVERVIEW_GRID = { zoom: 12, x: 2198, y: 1341, columns: 5, rows: 5, tileSize: 512 };
export const OVERVIEW_LAYER = 'berlin-overview';
export const OVERVIEW_BACKDROP = 'berlin-overview-backdrop';

export function tileLongitude(x: number) {
  return x / 2 ** OVERVIEW_GRID.zoom * 360 - 180;
}

export function tileLatitude(y: number) {
  return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** OVERVIEW_GRID.zoom))) * 180 / Math.PI;
}

const bounds: [number, number, number, number] = [
  tileLongitude(OVERVIEW_GRID.x), tileLatitude(OVERVIEW_GRID.y + OVERVIEW_GRID.rows),
  tileLongitude(OVERVIEW_GRID.x + OVERVIEW_GRID.columns), tileLatitude(OVERVIEW_GRID.y),
];

export function overviewFits(zoom: number, west: number, south: number, east: number, north: number) {
  return zoom >= OVERVIEW_GRID.zoom && zoom < OVERVIEW_GRID.zoom + 0.9 &&
    west >= bounds[0] && south >= bounds[1] && east <= bounds[2] && north <= bounds[3];
}

export function cityOverviewStyle(theme: Theme, origin: string): StyleSpecification {
  const tiles = origin + '/basemap/overview/' + theme + '/{x}-{y}.webp';
  const [west, south, east, north] = bounds;
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      [OVERVIEW_BACKDROP]: {
        type: 'image', url: origin + '/basemap/overview/' + theme + '/city.webp',
        coordinates: [[west, north], [east, north], [east, south], [west, south]],
      },
      [OVERVIEW_LAYER]: {
        type: 'raster', tileSize: OVERVIEW_GRID.tileSize,
        minzoom: OVERVIEW_GRID.zoom, maxzoom: OVERVIEW_GRID.zoom, bounds, tiles: [tiles],
        attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': theme === 'dark' ? '#15120e' : '#ffffff' } },
      { id: OVERVIEW_BACKDROP, type: 'raster', source: OVERVIEW_BACKDROP, maxzoom: OVERVIEW_GRID.zoom,
        paint: { 'raster-fade-duration': 0 } },
      { id: OVERVIEW_LAYER, type: 'raster', source: OVERVIEW_LAYER, paint: { 'raster-fade-duration': 0 } },
    ],
  };
}

/** Keep the existing tiles under incoming vectors until the detailed map is idle. */
export function addOverviewBacking(vector: StyleSpecification, overview: StyleSpecification): StyleSpecification {
  const [background, ...layers] = vector.layers;
  return { ...vector, sources: { ...overview.sources, ...vector.sources },
    layers: [background, ...overview.layers.slice(1), ...layers] };
}

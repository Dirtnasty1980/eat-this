// The same Berlin tiles serve both palettes. Outside the local window,
// MapLibre keeps the provider URL from the current TileJSON.
// The zoom ranges use disjoint tile coordinates in Berlin, so the file
// name stays independent of the current provider revision.
export const STREET_GRIDS = [
  { zoom: 11, x: 1099, y: 670, size: 4 },
  { zoom: 12, x: 2198, y: 1341, size: 5 },
  { zoom: 13, x: 4398, y: 2683, size: 7 },
  { zoom: 14, x: 8798, y: 5369, size: 9 },
];
const STREET_REVISION = '20261226a';

export const STREET_TEMPLATE = 'berlin://tiles/{z}/{x}/{y}.pbf';
export const STREET_GLYPHS = '/basemap/streets/noto-regular-0-255.pbf.gz';

export function localStreetTile(x: number, y: number) {
  return '/basemap/streets/' + x + '-' + y + '.pbf.gz?v=' + STREET_REVISION;
}

export function streetTileUrl(url: string, origin = '') {
  const match = /^(?:https:\/\/tiles\.openfreemap\.org\/planet\/[^/]+|berlin:\/\/tiles)\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(url);
  if (!match) return url;
  const grid = STREET_GRIDS.find(entry => entry.zoom === Number(match[1]));
  if (!grid) return url;
  const x = Number(match[2]), y = Number(match[3]);
  if (x < grid.x || y < grid.y || x >= grid.x + grid.size || y >= grid.y + grid.size) return url;
  return origin + localStreetTile(x, y);
}

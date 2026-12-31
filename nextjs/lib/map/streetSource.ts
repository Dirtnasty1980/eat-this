import type { VectorSourceSpecification } from 'maplibre-gl';
import { STREET_MANIFEST } from './cityOverview';
import { STREET_TEMPLATE, streetTileUrl } from './streetTiles';

let resolving: Promise<void> | undefined;
let prepared: { source: VectorSourceSpecification; time: number } | undefined;

// WebKit can request TileJSON twice even with a warm HTTP cache. Pass a
// recent, complete source directly to both styles and share pending requests.
export function warmStreetSource() {
  if (!navigator.onLine || preparedStreetSource()) return;
  return resolving ??= readManifest().finally(() => { resolving = undefined; });
}

async function readManifest() {
  try {
    const response = await fetch(STREET_MANIFEST);
    if (!response.ok) return;
    const { tiles, minzoom, maxzoom, attribution } = await response.json();
    if (!Array.isArray(tiles) || !tiles.length ||
        !tiles.every(url => typeof url === 'string' && url.startsWith('https://tiles.openfreemap.org/'))) return;
    const source: VectorSourceSpecification = { type: 'vector', tiles };
    if (Number.isFinite(minzoom)) source.minzoom = minzoom;
    if (Number.isFinite(maxzoom)) source.maxzoom = maxzoom;
    if (typeof attribution === 'string') source.attribution = attribution;
    prepared = { source, time: performance.now() };
  } catch { /* A later remote tile or retry can request the manifest again. */ }
}

export function preparedStreetSource() {
  return prepared && performance.now() - prepared.time < 60_000 ? prepared.source : undefined;
}

// A phone can draw the packaged Berlin grid before the provider has
// supplied the versioned URL. Only a tile outside the grid waits for it.
export function phoneStreetSource(): VectorSourceSpecification {
  return preparedStreetSource() ?? { type: 'vector', tiles: [STREET_TEMPLATE], maxzoom: 14 };
}

export function resolveStreetTile(url: string, origin: string) {
  const local = streetTileUrl(url, origin);
  if (!local.startsWith('berlin://')) return { url: local };
  return remoteTile(url);
}

async function remoteTile(url: string) {
  await warmStreetSource();
  const template = preparedStreetSource()?.tiles?.[0];
  const coordinates = /^berlin:\/\/tiles\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(url);
  if (!template || !coordinates) throw new Error('Street tiles unavailable');
  const [, z, x, y] = coordinates;
  return { url: template.replace('{z}', z).replace('{x}', x).replace('{y}', y) };
}

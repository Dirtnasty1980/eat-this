import { mapWorkerUrl } from './mapWorkerUrl';
import { localStreetTile, STREET_GLYPHS } from '@/lib/map/streetTiles';
import { OVERVIEW_GRID, PHONE_VIEW, STREET_MANIFEST, phoneArtwork } from '@/lib/map/cityOverview';
import { currentTheme } from '@/lib/theme';
import { loadBasemapStyle } from './basemapStyle';
import type { VectorSourceSpecification } from 'maplibre-gl';

type StreetLayer = typeof import('./MapCanvasLayer');
let pending: Promise<StreetLayer> | undefined;
export const pendingStreetLayer = () => pending;

let releaseWorkers: (() => void) | undefined;

export function releaseStreetWorkers() {
  // react-map-gl removes its Map in a child cleanup.
  queueMicrotask(() => {
    if (document.querySelector('[data-map-canvas], .maplibregl-map')) return;
    releaseWorkers?.();
    releaseWorkers = undefined;
  });
}

// Parse the renderer before mounting the canvas. On a direct phone visit,
// the worker can also initialise while React prepares the map controls.
export function warmStreetRenderer(startWorkers = false) {
  void import('maplibre-gl').then(renderer => {
    if (!startWorkers || releaseWorkers || !document.querySelector('[data-map-canvas]')) return;
    renderer.setWorkerUrl(mapWorkerUrl());
    renderer.prewarm();
    releaseWorkers = renderer.clearPrewarmedResources;
  }).catch(() => {});
}

// The phone view spans one column of native z12 tiles. Start their immutable
// requests while React builds the controls so the GL worker can use the cache.
export function warmPhoneTiles(priority: RequestPriority = 'auto') {
  const size = OVERVIEW_GRID.tileSize * 2;
  const x = OVERVIEW_GRID.x / 2 + PHONE_VIEW.left / size;
  const top = OVERVIEW_GRID.y / 2 + PHONE_VIEW.top / size;
  const urls = [STREET_GLYPHS];
  for (let y = Math.floor(top); y < top + PHONE_VIEW.height / size; y++) {
    urls.push(localStreetTile(x, y));
  }
  for (const url of urls) warmFile(url, priority);
}

const warming = new Set<string>();
function warmFile(url: string, priority: RequestPriority) {
  if (warming.has(url)) return;
  warming.add(url);
  void fetch(url, { priority }).then(async response => {
    if (!response.ok) throw Error(String(response.status));
    await response.arrayBuffer();
  }).catch(() => warming.delete(url));
}

// Only same-origin assets for the initial phone view. Worker startup,
// provider requests and the GL context belong to the actual map page.
export function warmPhoneFiles() {
  const theme = currentTheme();
  warmFile(phoneArtwork(theme), 'low');
  warmFile(mapWorkerUrl(), 'low');
  warmPhoneTiles('low');
  void loadBasemapStyle(theme).catch(() => {});
  void loadStreetLayer().catch(() => {});
}

let resolving = false;
let prepared: { source: VectorSourceSpecification; time: number } | undefined;

// WebKit can request TileJSON twice even with a warm HTTP cache. Pass a
// recent, complete source directly to both styles. On a miss or a failed
// request MapLibre resolves the provider URL and handles retries as usual.
export async function warmStreetSource() {
  if (!navigator.onLine || resolving || preparedStreetSource()) return;
  resolving = true;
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
  } catch { /* Speculative. The normal source URL remains available. */ } finally {
    resolving = false;
  }
}

export function preparedStreetSource() {
  return prepared && performance.now() - prepared.time < 60_000 ? prepared.source : undefined;
}

export function loadStreetLayer() {
  pending ??= import(/* webpackChunkName: "map-streets" */ './MapCanvasLayer').finally(() => { pending = undefined; });
  return pending;
}

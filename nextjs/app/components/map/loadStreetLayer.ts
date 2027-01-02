import { mapWorkerUrl } from './mapWorkerUrl';
import { localStreetTile, STREET_GLYPHS } from '@/lib/map/streetTiles';
import { OVERVIEW_GRID, PHONE_VIEW, phoneArtwork } from '@/lib/map/cityOverview';
import { currentTheme } from '@/lib/theme';
import { loadBasemapStyle } from './basemapStyle';

type StreetLayer = typeof import('./MapCanvasLayer');
let pending: Promise<StreetLayer> | undefined;
export const pendingStreetLayer = () => pending;

let releaseWorkers: (() => void) | undefined;

export function releaseStreetWorkers() {
  // react-map-gl removes its Map in a child cleanup.
  queueMicrotask(() => {
    if (document.querySelector('[data-map-canvas], .maplibregl-map')) return;
    // A context denied under memory pressure can recover on the next visit.
    if (window.mapWebGL2Available === false) delete window.mapWebGL2Available;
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
}

export function loadStreetLayer() {
  pending ??= import(/* webpackChunkName: "map-streets" */ './MapCanvasLayer').finally(() => { pending = undefined; });
  return pending;
}

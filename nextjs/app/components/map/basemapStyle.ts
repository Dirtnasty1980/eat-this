import type { StyleSpecification } from 'maplibre-gl';
import { BASEMAP_REVISION } from '@/lib/map/cityOverview';
import type { Theme } from '@/lib/theme';

const cache = new Map<Theme, StyleSpecification>();
const requests = new Map<Theme, Promise<StyleSpecification>>();

export function cachedBasemapStyle(theme: Theme) {
  return cache.get(theme);
}

// A palette belongs to this build. Share one request with the mounting
// canvas, keeping failed requests retryable on the same page.
export function loadBasemapStyle(theme: Theme) {
  const cached = cache.get(theme);
  if (cached) return Promise.resolve(cached);
  const pending = requests.get(theme);
  if (pending) return pending;
  const path = theme === 'dark' ? '/basemap/style-dark.json' : '/basemap/style.json';
  const request = fetch(path + '?v=' + BASEMAP_REVISION).then(async response => {
    if (!response.ok) throw Error('Basemap ' + response.status);
    const style: StyleSpecification = await response.json();
    if (!Array.isArray(style.layers) || !style.sources?.carto) throw Error('Invalid basemap');
    cache.set(theme, style);
    return style;
  }).finally(() => requests.delete(theme));
  requests.set(theme, request);
  return request;
}

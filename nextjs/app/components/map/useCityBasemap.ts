import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as LibreMap, StyleSpecification } from 'maplibre-gl';
import { addOverviewBacking, cityOverviewStyle, OVERVIEW_BACKDROP, OVERVIEW_LAYER } from '@/lib/map/cityOverview';
import type { Theme } from '@/lib/theme';
import { basemapStyle } from './basemapStyle';

/** Street detail keeps the local tiles visible while vector streets arrive. */
export function useCityBasemap(theme: Theme, showStreets: boolean) {
  const overview = useMemo(() => cityOverviewStyle(theme, window.location.origin, true), [theme]);
  const [detail, setDetail] = useState<{ theme: Theme; style: StyleSpecification } | null>(null);
  const vectorTileError = useRef(false);
  const [unavailable, setUnavailable] = useState<Theme | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const url = basemapStyle(theme);
    vectorTileError.current = false;
    setUnavailable(null);
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw Error('Basemap ' + response.status);
        const vector: StyleSpecification = await response.json();
        if (!controller.signal.aborted) setDetail({ theme, style: addOverviewBacking(vector, overview) });
      } catch {
        if (!controller.signal.aborted) setUnavailable(theme);
      }
    }
    void load();
    return () => controller.abort();
  }, [overview, theme]);
  function setBacking(map: LibreMap, visibility: 'visible' | 'none') {
    for (const id of [OVERVIEW_LAYER, OVERVIEW_BACKDROP]) {
      if (map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== visibility) {
        map.setLayoutProperty(id, 'visibility', visibility);
      }
    }
  }
  function showBacking(map: LibreMap) {
    setBacking(map, 'visible');
  }
  function hideBacking(map: LibreMap) {
    if (!map.getLayer(OVERVIEW_BACKDROP) || map.getLayoutProperty(OVERVIEW_BACKDROP, 'visibility') === 'none') return;
    if (vectorTileError.current || detail?.theme !== theme ||
        !map.getSource('carto') || !map.isSourceLoaded('carto')) return;
    if (!map.queryRenderedFeatures(undefined, { layers: ['water', 'waterway', 'road-primary', 'road-minor', 'land'] }).length) return;
    setBacking(map, 'none');
  }
  function handleError(map: LibreMap, sourceId?: string) {
    if (sourceId && sourceId !== 'carto') return;
    vectorTileError.current = true;
    setUnavailable(theme);
    showBacking(map);
  }
  return {
    unavailable: unavailable === theme,
    style: showStreets && detail?.theme === theme ? detail.style : overview,
    showBacking, hideBacking, handleError,
  };
}

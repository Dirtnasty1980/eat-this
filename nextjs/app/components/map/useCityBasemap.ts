import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as LibreMap } from 'maplibre-gl';
import { addOverviewBacking, cityOverviewStyle, OVERVIEW_BACKDROP, OVERVIEW_LAYER } from '@/lib/map/cityOverview';
import type { Theme } from '@/lib/theme';
import { phoneStreetSource, preparedStreetSource } from '@/lib/map/streetSource';
import { shouldPreparePhoneStreets } from '@/lib/map/canWarmMap';
import { cachedBasemapStyle, loadBasemapStyle } from './basemapStyle';

/** Street detail keeps the local tiles visible while vector streets arrive. */
export function useCityBasemap(theme: Theme, showStreets: boolean, openingSpot: boolean) {
  // A prepared canvas is covered by the native overview. Only a direct
  // spot flight needs the small city backdrop during initialization.
  const [needsBackdrop] = useState(openingSpot);
  const [source] = useState(() => !openingSpot && shouldPreparePhoneStreets()
    ? phoneStreetSource() : preparedStreetSource());
  const overview = useMemo(() => {
    const style = cityOverviewStyle(theme, window.location.origin, true);
    if (!needsBackdrop) {
      delete style.sources[OVERVIEW_BACKDROP];
      style.layers = style.layers.filter(layer => layer.id !== OVERVIEW_BACKDROP);
    }
    if (source) style.sources.carto = source;
    return style;
  }, [source, theme, needsBackdrop]);
  const [loaded, setLoaded] = useState(() => cachedBasemapStyle(theme));
  const vectorTileError = useRef(false);
  const [unavailable, setUnavailable] = useState<Theme | null>(null);
  useEffect(() => {
    let active = true;
    vectorTileError.current = false;
    setUnavailable(null);
    void loadBasemapStyle(theme).then(style => {
      if (active) setLoaded(style);
    }, () => {
      if (active) setUnavailable(theme);
    });
    return () => { active = false; };
  }, [theme]);
  const detail = useMemo(() => {
    if (!loaded || loaded !== cachedBasemapStyle(theme)) return null;
    const style = addOverviewBacking(loaded, overview);
    if (source) style.sources.carto = source;
    return style;
  }, [loaded, theme, source, overview]);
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
    const backing = needsBackdrop ? OVERVIEW_BACKDROP : OVERVIEW_LAYER;
    if (!map.getLayer(backing) || map.getLayoutProperty(backing, 'visibility') === 'none') return;
    if (vectorTileError.current || !detail ||
        !map.getSource('carto') || !map.isSourceLoaded('carto')) return;
    // One painted street or polygon is enough. Avoid materializing the
    // whole city's features on the first frame after a pinch.
    const options = { layers: ['water', 'waterway', 'road-primary', 'road-minor', 'land'] };
    const { x, y } = map.project(map.getCenter());
    if (!map.queryRenderedFeatures([[x - 48, y - 48], [x + 48, y + 48]], options).length &&
        !map.queryRenderedFeatures(undefined, options).length) return;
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
    style: showStreets && detail ? detail : overview,
    showBacking, hideBacking, handleError,
  };
}

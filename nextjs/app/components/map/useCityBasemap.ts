import { useEffect, useMemo, useRef, useState } from 'react';
import { MercatorCoordinate, type Map as LibreMap, type PaddingOptions, type StyleSpecification } from 'maplibre-gl';
import { addOverviewBacking, cityOverviewStyle, overviewFits, OVERVIEW_BACKDROP, OVERVIEW_LAYER } from '@/lib/map/cityOverview';
import type { Theme } from '@/lib/theme';
import { basemapStyle } from './basemapStyle';

interface OpeningView {
  longitude: number; latitude: number; zoom: number;
  padding?: PaddingOptions;
}

function openingFits(view: OpeningView) {
  const scale = 512 * 2 ** view.zoom;
  const center = MercatorCoordinate.fromLngLat([view.longitude, view.latitude]);
  const pad = view.padding;
  const x = (window.innerWidth + (pad?.left ?? 0) - (pad?.right ?? 0)) / 2;
  const y = (window.innerHeight + (pad?.top ?? 0) - (pad?.bottom ?? 0)) / 2;
  const nw = new MercatorCoordinate(center.x - x / scale, center.y - y / scale).toLngLat();
  const se = new MercatorCoordinate(center.x + (window.innerWidth - x) / scale,
    center.y + (window.innerHeight - y) / scale).toLngLat();
  return overviewFits(view.zoom, nw.lng, se.lat, se.lng, nw.lat);
}

export function useCityBasemap(theme: Theme, opening: OpeningView) {
  const [startedInOverview] = useState(() => openingFits(opening));
  const [needsVectors, setNeedsVectors] = useState(!startedInOverview);
  const [detail, setDetail] = useState<{ theme: Theme; style: StyleSpecification | string } | null>(null);
  const vectorTileError = useRef(false);
  const overview = useMemo(() => cityOverviewStyle(theme, window.location.origin), [theme]);

  useEffect(() => {
    if (!needsVectors || !startedInOverview || detail) return;
    const controller = new AbortController();
    const url = basemapStyle(theme);
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw Error('Basemap ' + response.status);
        const vector: StyleSpecification = await response.json();
        if (!controller.signal.aborted) setDetail({ theme, style: addOverviewBacking(vector, overview) });
      } catch {
        if (!controller.signal.aborted) setDetail({ theme, style: url });
      }
    }
    void load();
    return () => controller.abort();
  }, [detail, needsVectors, overview, startedInOverview, theme]);

  function checkCamera(map: LibreMap) {
    if (needsVectors) return;
    const bounds = map.getBounds();
    if (map.getPitch() !== 0 || map.getBearing() !== 0 || Math.abs(map.getZoom() - opening.zoom) > 0.1 ||
        !overviewFits(map.getZoom(), bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth())) {
      setNeedsVectors(true);
    }
  }

  function removeBacking(map: LibreMap) {
    if (vectorTileError.current || detail?.theme !== theme || !map.getLayer(OVERVIEW_LAYER) || !map.getSource('carto') ||
        !map.isSourceLoaded('carto')) return;
    // MapLibre also calls failed tiles loaded. A valid vector feature confirms
    // drawing succeeded before we remove the fallback from this camera view.
    if (!map.queryRenderedFeatures(undefined, { layers: ['water', 'waterway', 'road_pri_fill_noramp'] }).length) return;
    for (const id of [OVERVIEW_LAYER, OVERVIEW_BACKDROP]) {
      map.removeLayer(id);
      map.removeSource(id);
    }
  }

  let style: StyleSpecification | string = basemapStyle(theme);
  if (startedInOverview && !detail) style = overview;
  if (detail?.theme === theme) style = detail.style;
  function handleError(sourceId?: string) {
    if (sourceId === 'carto') vectorTileError.current = true;
    setNeedsVectors(true);
  }
  return { style, checkCamera, removeBacking, handleError };
}

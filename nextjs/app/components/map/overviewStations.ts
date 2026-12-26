import type * as L from 'leaflet';
import type { OverviewLayers } from './overviewLayers';
import styles from './MapOverview.module.css';

import transit from '@/public/basemap/transit-berlin.json';
import { openingPosition, OVERVIEW_GRID } from '@/lib/map/cityOverview';

// Use the same geographic cells on the first frame and on every pan.
const stations = transit.features.slice().sort((a, b) => a.properties.s - b.properties.s)
  .map(({ geometry, properties }) => {
    const [lng, lat] = geometry.coordinates;
    return { lng, lat, ...openingPosition({ lng, lat }),
      signs: properties.m === 'us' ? 'SU' : properties.m.toUpperCase() };
  });

export function overviewStations(planeSize: number) {
  const used = new Set<string>();
  return stations.filter(({ x, y }) => {
    const cell = Math.floor(x * planeSize / 2500) + ',' + Math.floor(y * planeSize / 1700);
    if (used.has(cell)) return false;
    used.add(cell);
    return true;
  });
}

/** The overview uses the same station data and interchange priority as the detail layer. */
export function addOverviewStations(map: L.Map, layers: OverviewLayers) {
  const mounted = new Map<(typeof stations)[number], HTMLElement>();
  function draw() {
    if (map.getZoom() < 12.5) {
      for (const signs of mounted.values()) signs.remove();
      mounted.clear();
      return;
    }
    const stale = new Set(mounted.keys());
    const visible = map.getBounds().pad(.1);
    for (const station of overviewStations(OVERVIEW_GRID.tileSize * OVERVIEW_GRID.columns * map.getZoomScale(map.getZoom(), OVERVIEW_GRID.zoom))) {
      const { lng, lat } = station;
      if (!visible.contains([lat, lng])) continue;
      if (stale.delete(station)) continue;
      const signs = document.createElement('span');
      signs.className = styles.station;
      signs.setAttribute('aria-hidden', 'true');
      for (const letter of station.signs) {
        const badge = document.createElement('b');
        badge.dataset.line = letter;
        badge.textContent = letter;
        signs.append(badge);
      }
      layers.place(signs, lng, lat);
      mounted.set(station, signs);
    }
    for (const station of stale) {
      mounted.get(station)!.remove();
      mounted.delete(station);
    }
  }
  draw();
  map.on('moveend', draw);
  return () => { map.off('moveend', draw); };
}

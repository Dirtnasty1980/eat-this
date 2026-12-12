import * as L from 'leaflet';
import styles from './MapOverview.module.css';

type Stations = { features: { geometry: { coordinates: [number, number] }; properties: { m: 'u' | 's' | 'us'; s: number; n: string } }[] };

/** The overview uses the same station data and interchange priority as the detail layer. */
export function addOverviewStations(map: L.Map) {
  const controller = new AbortController();
  const layer = L.layerGroup().addTo(map);
  let stations: Stations | undefined;
  function draw() {
    layer.clearLayers();
    if (!stations || map.getZoom() < 12.5) return;
    const visible = map.getBounds().pad(.1);
    const used = new Set<string>();
    for (const { geometry, properties } of stations.features) {
      const [lng, lat] = geometry.coordinates;
      if (!visible.contains([lat, lng])) continue;
      const pos = map.latLngToLayerPoint([lat, lng]);
      const cell = Math.floor(pos.x / 25) + ',' + Math.floor(pos.y / 17);
      if (used.has(cell)) continue;
      used.add(cell);
      const signs = document.createElement('span');
      signs.className = styles.station;
      signs.setAttribute('aria-hidden', 'true');
      for (const letter of properties.m === 'us' ? 'SU' : properties.m.toUpperCase()) {
        const badge = document.createElement('b');
        badge.dataset.line = letter;
        badge.textContent = letter;
        signs.append(badge);
      }
      const icon = L.divIcon({ html: signs, className: '', iconSize: [properties.m === 'us' ? 22 : 10, 10] });
      L.marker([lat,lng], { icon, interactive: false, keyboard: false, pane: 'overlayPane' }).addTo(layer);
    }
  }
  void fetch('/basemap/transit-berlin.json', { signal: controller.signal }).then(async response => {
    if (!response.ok) return;
    const data: Stations = await response.json();
    if (controller.signal.aborted) return;
    stations = data;
    stations.features.sort((a,b) => a.properties.s - b.properties.s);
    draw();
  }).catch(() => {});
  map.on('moveend', draw);
  return () => { controller.abort(); map.off('moveend', draw); layer.remove(); };
}

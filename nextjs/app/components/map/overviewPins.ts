import * as L from 'leaflet';
import { updatePinTabStop, movePinFocus } from './pinFocus';
import { SPOT_MARKER, SPOT_MARKER_SIZES, SPOT_MARKER_SOURCES } from '@/lib/map/spotMarker';
import type { MapRestaurant } from '@/lib/types';
import type { OverviewProps } from './LazyMapCanvasLayer';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import styles from './MapMarkers.module.css';

/** Leaflet moves each wrapper. The control inside owns the single keyboard tab stop. */
export function installOverviewPins(map: L.Map, props: () => OverviewProps) {
  const group = L.layerGroup().addTo(map);
  const pins = new Map<string, { marker: L.Marker; button: HTMLButtonElement; iconArt: HTMLImageElement; name: HTMLSpanElement; spot: MapRestaurant }>();
  let frame = 0;
  let hovered: HTMLButtonElement | null = null;
  function stack(marker: L.Marker, button: HTMLButtonElement) {
    const active = button === hovered || button === document.activeElement;
    marker.setZIndexOffset(active ? 3000 : button.getAttribute('aria-pressed') === 'true' ? 2000 : 0);
  }
  function add(spot: MapRestaurant) {
    const button = document.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.dataset.spotPin = spot._id;
    button.className = styles.pinLogo + (spot.mustEatCount > 0 ? ' ' + styles.pinLogoHasMust : '');
    button.setAttribute('aria-label', spot.name);
    button.setAttribute('aria-pressed', 'false');
    const iconArt = document.createElement('img');
    iconArt.sizes = SPOT_MARKER_SIZES;
    iconArt.srcset = SPOT_MARKER_SOURCES;
    iconArt.src = SPOT_MARKER;
    iconArt.alt = '';
    iconArt.width = 228;
    iconArt.height = 254;
    iconArt.draggable = false;
    iconArt.className = styles.pinLogoArt;
    iconArt.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = styles.spotName;
    name.dataset.spotName = '';
    name.setAttribute('aria-hidden', 'true');
    name.textContent = spot.name;
    button.append(iconArt, name);
    button.onclick = event => {
      event.stopPropagation();
      props().onRestaurantClick(pins.get(spot._id)!.spot);
    };
    button.onkeydown = event => movePinFocus(button, event);
    const icon = L.divIcon({ html: button, className: '', iconSize: [0, 0], iconAnchor: [0, 0] });
    const marker = L.marker([spot.lat, spot.lng], { icon, keyboard: false, interactive: false }).addTo(group);
    // The accessible native button receives pointer input inside the non-interactive wrapper.
    button.style.pointerEvents = 'auto';
    button.onpointerenter = event => {
      if (event.pointerType !== 'touch') {
        hovered = button;
        stack(marker, button);
      }
      void loadMapSheetDetail();
    };
    button.onpointerleave = () => {
      if (hovered === button) hovered = null;
      stack(marker, button);
    };
    button.onfocus = () => {
      stack(marker, button);
      void loadMapSheetDetail();
    };
    button.onblur = () => stack(marker, button);
    pins.set(spot._id, { marker, button, iconArt, name, spot });
  }
  function update() {
    cancelAnimationFrame(frame);
    const bounds = map.getBounds().pad(0.6);
    const spots = props().displayedRestaurants.filter(r => bounds.contains([r.lat, r.lng]));
    const retained = new Set(spots.map(r => r._id));
    for (const [id, pin] of pins) {
      if (retained.has(id)) continue;
      if (hovered === pin.button) hovered = null;
      group.removeLayer(pin.marker);
      pins.delete(id);
    }
    let i = 0;
    function batch() {
      // Leave most of the frame for input, layout and paint. A fast phone can
      // place more markers per frame without making a slow phone do the same work.
      const deadline = performance.now() + 4;
      let added = 0;
      while (i < spots.length && added < 40) {
        const spot = spots[i++];
        const pin = pins.get(spot._id);
        if (!pin) { add(spot); added++; }
        else if (pin.spot !== spot) {
          pin.spot = spot;
          pin.marker.setLatLng([spot.lat, spot.lng]);
          pin.button.setAttribute('aria-label', spot.name);
          pin.name.textContent = spot.name;
          pin.button.classList.toggle(styles.pinLogoHasMust, spot.mustEatCount > 0);
        }
        if (performance.now() >= deadline) break;
      }
      if (i < spots.length) frame = requestAnimationFrame(batch);
      else {
        const focusedId = props().focusedRestaurantId;
        for (const [id, pin] of pins) {
          const selected = id === focusedId;
          // Hover and focus update their own stacking. Reposition only pins whose selection changed.
          if (pin.button.getAttribute('aria-pressed') === String(selected)) continue;
          pin.button.classList.toggle(styles.pinLogoActive, selected);
          const sizes = selected ? '67px' : SPOT_MARKER_SIZES;
          if (pin.iconArt.sizes !== sizes) pin.iconArt.sizes = sizes;
          pin.button.setAttribute('aria-pressed', String(selected));
          stack(pin.marker, pin.button);
        }
        updatePinTabStop(map.getContainer());
      }
    }
    batch();
  }
  return { update, remove() {
    cancelAnimationFrame(frame);
    group.remove();
  } };
}

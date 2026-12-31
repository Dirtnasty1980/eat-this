import * as L from 'leaflet';
import { updatePinTabStop, movePinFocus } from './pinFocus';
import { SPOT_MARKER, SPOT_MARKER_SIZES, SPOT_MARKER_SOURCES } from '@/lib/map/spotMarker';
import type { MapRestaurant } from '@/lib/types';
import type { OverviewProps } from './LazyMapCanvasLayer';
import type { OverviewLayers } from './overviewLayers';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import styles from './MapMarkers.module.css';
import { spacePins } from './pinSpacing';

export function installOverviewPins(map: L.Map, layers: OverviewLayers, props: () => OverviewProps) {
  const pins = new Map<string, { button: HTMLButtonElement; iconArt: HTMLImageElement; spot: MapRestaurant }>();
  let frame = 0;
  function position(button: HTMLButtonElement, spot: MapRestaurant) {
    const y = layers.place(button, spot.lng, spot.lat);
    // Southern pins overlap northern neighbours, independently of zoom.
    button.style.setProperty('--pin-order', String(Math.round(y * 1000)));
  }
  function syncHeart(button: HTMLButtonElement, spot: MapRestaurant) {
    const { favoriteIds, savedLabel } = props();
    const label = favoriteIds?.has(spot._id) ? savedLabel : undefined;
    const name = label ? `${spot.name}, ${label}` : spot.name;
    if (button.getAttribute('aria-label') !== name) button.setAttribute('aria-label', name);
    const badge = button.lastElementChild;
    if (badge?.hasAttribute('data-pin-heart')) {
      if (!label) badge.remove();
      return;
    }
    if (!label) return;
    const heart = document.createElement('span');
    heart.dataset.pinHeart = '';
    heart.setAttribute('aria-hidden', 'true');
    heart.textContent = '♥';
    button.append(heart);
  }
  function add(spot: MapRestaurant) {
    const button = document.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.dataset.spotPin = spot._id;
    button.className = styles.pinLogo + (spot.mustEatCount > 0 ? ' ' + styles.pinLogoHasMust : '');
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
    button.append(iconArt);
    syncHeart(button, spot);
    button.onclick = event => {
      event.stopPropagation();
      props().onRestaurantClick(pins.get(spot._id)!.spot);
    };
    button.onkeydown = event => movePinFocus(button, event);
    position(button, spot);
    button.onpointerenter = event => {
      if (event.pointerType !== 'touch') void loadMapSheetDetail();
    };
    button.onfocus = () => { void loadMapSheetDetail(); };
    pins.set(spot._id, { button, iconArt, spot });
  }
  function update() {
    cancelAnimationFrame(frame);
    // Buffer a swipe in screen pixels. On tall screens the map continues
    // under the sheet, so a second full screen of pins is unnecessary.
    const size = map.getSize();
    const margin = Math.min(size.x, size.y) * 0.6;
    const bounds = L.latLngBounds(
      map.containerPointToLatLng([-margin, -margin]),
      map.containerPointToLatLng([size.x + margin, size.y + margin]),
    );
    const spots = props().displayedRestaurants.filter(r => bounds.contains([r.lat, r.lng]));
    const focusedId = props().focusedRestaurantId;
    const target = focusedId && spots.find(spot => spot._id === focusedId);
    if (target && !pins.has(target._id)) add(target);
    // Replace the visible server links in this layout pass. Only the buffer
    // outside the viewport can be spread across multiple animation frames.
    if (!pins.size || (pins.size === 1 && target)) {
      const view = map.getBounds().pad(0.08);
      for (const spot of spots) {
        if (!pins.has(spot._id) && view.contains([spot.lat, spot.lng])) add(spot);
      }
    }
    const retained = new Set(spots.map(r => r._id));
    for (const [id, pin] of pins) {
      if (retained.has(id)) {
        syncHeart(pin.button, pin.spot);
        const selected = id === focusedId;
        if (pin.button.getAttribute('aria-pressed') !== String(selected)) {
          pin.button.classList.toggle(styles.pinLogoActive, selected);
          pin.iconArt.sizes = selected ? '67px' : SPOT_MARKER_SIZES;
          pin.button.setAttribute('aria-pressed', String(selected));
        }
        continue;
      }
      pin.button.remove();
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
          position(pin.button, spot);
          syncHeart(pin.button, spot);
          pin.button.classList.toggle(styles.pinLogoHasMust, spot.mustEatCount > 0);
        }
        if (performance.now() >= deadline) break;
      }
      if (i < spots.length) frame = requestAnimationFrame(batch);
      else {
        spacePins(Array.from(pins.values(), ({ button, spot }) => {
          const { x, y } = map.project([spot.lat, spot.lng]);
          return { button, x, y };
        }), map.getZoom() - 1);
        updatePinTabStop(map.getContainer());
      }
    }
    batch();
  }
  return { update, remove() {
    cancelAnimationFrame(frame);
    pins.clear();
  } };
}

'use client';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import * as L from 'leaflet';
import { currentTheme, subscribeTheme } from '@/lib/theme';
import { isPhoneViewport, isSheetViewport } from '@/lib/map/viewport';
import { BERLIN_VIEW } from '@/lib/map/defaultView';
import { OVERVIEW_GRID, overviewBounds, overviewAsset, PHONE_VIEW, phoneArtwork } from '@/lib/map/cityOverview';
import { transferPadding } from '@/lib/map/useDetailMap';
import { phoneSpotPadding, type InitialCamera } from '@/lib/map/useMapCamera';
import type { OpeningPlane } from './MapOpening';
import type { OverviewProps } from './LazyMapCanvasLayer';
import { createOverviewLayers } from './overviewLayers';
import { warmStreetRenderer } from './loadStreetLayer';
import { warmStreetSource } from '@/lib/map/streetSource';
import { pinSizes } from './pinSpacing';
import { installOverviewPins } from './overviewPins';
import { addOverviewStations } from './overviewStations';
import styles from './MapOverview.module.css';

declare const LEAFLET_CSS: string;

const [west, south, east, north] = overviewBounds;
const bounds = L.latLngBounds([south, west], [north, east]);

// Leaflet 1.9 removes touchstart and wheel from the host, but leaves an
// active pinch on document and pending zoom callbacks targeting the old panes.
function cancelOverviewZoom(map: L.Map) {
  const pinch = map.touchZoom as L.Handler & {
    _onTouchMove: L.DomEvent.EventHandlerFn;
    _onTouchEnd: L.DomEvent.EventHandlerFn;
    _animRequest?: number;
  };
  // Leaflet registers these on document even though its types only list elements.
  const target = document as unknown as HTMLElement;
  L.DomEvent.off(target, 'touchmove', pinch._onTouchMove, pinch);
  L.DomEvent.off(target, 'touchend touchcancel', pinch._onTouchEnd, pinch);
  if (pinch._animRequest != null) L.Util.cancelAnimFrame(pinch._animRequest);
  window.clearTimeout((map.scrollWheelZoom as L.Handler & { _timer?: number })._timer);
  // The transition fallback timer checks this flag before moving the map.
  (map as L.Map & { _animatingZoom: boolean })._animatingZoom = false;
}

export default function MapOverview(props: OverviewProps & {
  fallback: boolean;
  onTilesReady: () => void;
  onPinch?: () => void;
  zoomGroupRef: RefObject<((lng: number, lat: number, zoom: number) => void) | null>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const applyingCamera = useRef(false);
  const leaflet = useRef<L.Map | null>(null);
  const fillEdges = useRef<() => void>(null);
  const refresh = useRef<() => void>(() => {});
  const previewId = useRef(props.selectedRestaurant?._id);
  // Align the preview with the saved camera before the fallback's first frame.
  useLayoutEffect(() => {
    const target = host.current!;
    const { detailMap } = latest.current;
    const savedCamera = detailMap.overviewCamera.current;
    const opening: InitialCamera = savedCamera ?? latest.current.getInitialCamera() ?? {
      ...BERLIN_VIEW, padding: { left: 0, right: 0, top: 0, bottom: 0 },
    };
    const selected = latest.current.selectedRestaurant ?? latest.current.displayedRestaurants.find(s => s._id === latest.current.focusedRestaurantId);
    if (selected && !savedCamera) { opening.latitude = selected.lat; opening.longitude = selected.lng; }
    let padding = savedCamera && latest.current.fallback ? transferPadding(savedCamera, target.clientHeight) : opening.padding;
    const offset = () => L.point(((padding.left ?? 0) - (padding.right ?? 0)) / 2, ((padding.top ?? 0) - (padding.bottom ?? 0)) / 2);
    // Leaflet measures zoom in 256px tiles, the detail renderer in 512px tiles.
    const plane = target.parentElement?.querySelector<OpeningPlane>('[data-opening-plane]');
    const gesture = plane?.takeCamera?.();
    if (plane) plane.controlled = true;
    // Keep the search preview in place until the normal search refit runs.
    // Only a real gesture should mark the camera as user-controlled.
    const canAdopt = !selected && !savedCamera && !detailMap.requested && !latest.current.location;
    const preview = (latest.current.hasSearch || latest.current.fitOpening) && !isSheetViewport()
      ? plane?.getBoundingClientRect() : null;
    const frame = canAdopt ? gesture ?? preview : null;
    const moved = canAdopt && !!gesture;
    const zoom = frame
      ? OVERVIEW_GRID.zoom + Math.log2(frame.width / (OVERVIEW_GRID.columns * OVERVIEW_GRID.tileSize))
      : opening.zoom + 1;
    const map = L.map(target, {
      zoomControl: false, zoomSnap: 0, minZoom: 3, maxZoom: 21, attributionControl: false,
      zoomAnimation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      fadeAnimation: false, trackResize: false,
    });
    leaflet.current = map;
    const panel = target.closest('[data-map-body]')?.querySelector<HTMLElement>('[data-map-sheet]');
    // A short list leaves map space visible below its last row.
    const visibleSize = () => {
      const size = map.getSize();
      if (!panel || isSheetViewport() || latest.current.panelHidden || panel.offsetHeight < size.y) return size;
      return size.subtract([panel.offsetWidth, 0]);
    };
    const coversView = () => bounds.contains(map.containerPointToLatLng([0, 0])) &&
      bounds.contains(map.containerPointToLatLng(visibleSize()));
    let overviewZoom = zoom;
    const overview = {
      getContainer: () => target,
      project: ([lng, lat]: [number, number]) => map.latLngToContainerPoint([lat, lng]),
    };
    let previewPan = false;
    detailMap.overviewRef.current = {
      ...overview,
      panBy(offset) {
        previewPan = true;
        map.panBy(offset, { animate: false });
        previewPan = false;
      },
      getPitch: () => 0,
      getBearing: () => 0,
      resize: () => map.invalidateSize({ pan: true, animate: false }),
      flyTo(options) {
        const c = options.center;
        if (!c) return;
        const point = Array.isArray(c) ? L.latLng(c[1], c[0]) : L.latLng(c.lat, 'lng' in c ? c.lng : c.lon);
        if (!bounds.contains(point)) {
          if (!latest.current.fallback) detailMap.run(streets => streets.flyTo(options));
          return;
        }
        if (typeof options.padding === 'number') {
          const n = options.padding;
          padding = { top: n, left: n, right: n, bottom: n };
        } else padding = { ...padding, ...options.padding };
        const targetZoom = Math.min(16, (options.zoom ?? map.getZoom() - 1) + 1);
        overviewZoom = targetZoom;
        applyingCamera.current = true;
        const projected = map.project(point, targetZoom).subtract(offset());
        // A wide screen can expose the edge of Berlin even when the district
        // fits comfortably. Shift only into free horizontal space, keeping the
        // entire outline and every result inside the padded viewport.
        const { district, displayedRestaurants, fallback } = latest.current;
        if (district && !fallback && !isSheetViewport() && options.zoom != null) {
          const half = map.getSize().x / 2;
          const min = map.project(bounds.getNorthWest(), targetZoom).x + half + 1;
          const max = map.project(bounds.getSouthEast(), targetZoom).x + half - visibleSize().x - 1;
          const x = Math.max(min, Math.min(max, projected.x));
          if (min <= max && x !== projected.x && [...district.points, ...displayedRestaurants].every(spot => {
            const dx = map.project([spot.lat, spot.lng], targetZoom).x - x;
            return dx >= (padding.left ?? 0) - half && dx <= half - (padding.right ?? 0);
          })) projected.x = x;
        }
        const destination = map.unproject(projected, targetZoom);
        const distance = map.project(destination).distanceTo(map.project(map.getCenter()));
        if (options.duration && !latest.current.fallback && (distance > 1 || Math.abs(targetZoom - map.getZoom()) > 0.01)) {
          map.flyTo(destination, targetZoom, { duration: options.duration / 1000 });
        } else {
          map.setView(destination, targetZoom, { animate: false });
          applyingCamera.current = false;
        }
      },
    };
    // Match the exact pixel under the viewport centre, including the sheet's
    // asymmetric padding. Leaflet's world is 256 * 2^zoom pixels across.
    const hostRect = target.getBoundingClientRect();
    const center = frame
      ? map.unproject(map.project(bounds.getNorthWest(), zoom).add([
          hostRect.left + hostRect.width / 2 - frame.left,
          hostRect.top + hostRect.height / 2 - frame.top,
        ]), zoom)
      : map.unproject(map.project([opening.latitude, opening.longitude], zoom).subtract(offset()), zoom);
    map.setView(center, zoom);
    const sizePins = () => {
      const { art, scale } = pinSizes(map.getZoom() - 1);
      target.style.setProperty('--map-art-scale', art);
      target.style.setProperty('--map-pin-zoom', scale);
    };
    sizePins();
    map.on('zoomend', sizePins);
    const zoomGroupRef = latest.current.zoomGroupRef;
    zoomGroupRef.current = (lng, lat, targetZoom) => {
      const z = targetZoom + 1;
      const center = map.unproject(map.project([lat, lng], z).subtract(offset()), z);
      map.setView(center, z, { animate: false });
    };
    const tileUrl = () => overviewAsset(currentTheme(), '{x}-{y}.webp');
    const cityUrl = () => overviewAsset(currentTheme(), 'city.webp');
    const layers = createOverviewLayers(map);
    const { backing } = layers;
    backing.onload = () => {
      backing.onload = null;
      latest.current.onTilesReady();
    };
    const nativeZoom = OVERVIEW_GRID.zoom;
    const tiles = L.tileLayer(tileUrl(), {
      tileSize: OVERVIEW_GRID.tileSize, minNativeZoom: nativeZoom,
      maxNativeZoom: nativeZoom, bounds, noWrap: true,
    });
    let successful = false;
    tiles.on('tileload', () => { successful = true; });
    tiles.once('load', () => { if (successful) latest.current.onTilesReady(); });
    function positionOpening() {
      if (!plane?.isConnected) return;
      const corner = map.latLngToContainerPoint(bounds.getNorthWest());
      const size = map.latLngToContainerPoint(bounds.getSouthEast()).subtract(corner);
      Object.assign(plane.style, {
        left: corner.x + 'px', top: corner.y + 'px', width: size.x + 'px', height: size.y + 'px',
      });
    }
    function addTiles() {
      if (!map.hasLayer(tiles)) tiles.setUrl(tileUrl()).addTo(map);
    }
    function loadTiles() {
      if (!backing.parentElement) {
        backing.src = cityUrl();
        map.getPanes().tilePane.prepend(backing);
      }
      addTiles();
    }
    positionOpening();
    map.on('move zoom resize', positionOpening);
    // The initial rectangle stays opaque until the matching Leaflet image
    // has decoded. A drag loads only the surrounding grid it actually needs.
    const phone = plane?.querySelector<HTMLElement>('[data-phone-artwork]');
    const phoneUrl = () => phoneArtwork(currentTheme());
    let artwork: L.ImageOverlay | undefined;
    fillEdges.current = () => { if (artwork) addTiles(); };
    tiles.on('tileerror', loadTiles);
    if (!plane || (moved && (!phone?.offsetWidth || plane.hasAttribute('data-moved')))) loadTiles();
    if (phone?.offsetWidth && !selected && !latest.current.location) {
      const { left, top, width, height } = PHONE_VIEW;
      const origin = map.project(bounds.getNorthWest(), nativeZoom);
      const area = L.latLngBounds(map.unproject(origin.add([left, top]), nativeZoom),
        map.unproject(origin.add([left + width, top + height]), nativeZoom));
      // Keep the vector column at every fractional zoom. Its neighbours
      // can load independently when a drag exposes the edge.
      artwork = L.imageOverlay(phoneUrl(), area, { pane: 'tilePane', zIndex: 3 });
      artwork.once('load', () => {
        if (plane) layers.addPhoneLabels(plane);
        latest.current.onTilesReady();
      });
      artwork.once('error', () => { artwork?.remove(); artwork = undefined; addTiles(); });
      artwork.addTo(map);
    } else if (plane && !selected && !detailMap.requested && !latest.current.location) addTiles();
    const unsubscribe = subscribeTheme(() => {
      artwork?.setUrl(phoneUrl());
      if (backing.parentElement) backing.src = cityUrl();
      if (map.hasLayer(tiles)) tiles.setUrl(tileUrl());
    });
    const pins = installOverviewPins(map, layers, () => latest.current);
    const removeStations = addOverviewStations(map, layers);
    function saveCamera(center = map.getCenter(), z = map.getZoom()) {
      const p = map.unproject(map.project(center, z).add(offset()), z);
      const camera = { longitude: p.lng, latitude: p.lat, zoom: z - 1, padding, viewportHeight: target.clientHeight };
      detailMap.overviewCamera.current = camera;
      return camera;
    }
    const initial = saveCamera();
    if (moved) {
      latest.current.onUserMoveStart?.();
      latest.current.onMoveEnd({ overview, viewState: initial, originalEvent: true });
      if (Math.abs(zoom - opening.zoom - 1) > 0.01 || !bounds.contains(map.getBounds())) detailMap.open();
    }
    const updatePins = () => pins.update();
    refresh.current = updatePins;
    let resizing = false;
    let moving = false;
    const pointers = new Set<number>();
    let transfer: (() => void) | null = null;
    let tapFrame = 0;
    const finish = () => {
      if (moving || pointers.size || tapFrame || !transfer) return;
      const callback = transfer;
      transfer = null;
      callback();
    };
    const needsStreets = () => !latest.current.fallback && !latest.current.detailMap.requested;
    const interruptFit = () => {
      if (!applyingCamera.current) return;
      map.stop();
      overviewZoom = map.getZoom();
      saveCamera();
      applyingCamera.current = false;
      moving = false;
    };
    const down = (event: PointerEvent) => {
      interruptFit();
      pointers.add(event.pointerId);
      if (needsStreets() && event.target instanceof Element && event.target.closest('[data-spot-pin]')) {
        warmStreetRenderer();
      }
    };
    const up = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      // A pin receives its click after pointerup. Keep it mounted through
      // that click, even when the street frame became ready under the finger.
      if (event.type === 'pointerup' && !moving && !pointers.size &&
          event.target instanceof Element && event.target.closest('[data-spot-pin]')) {
        cancelAnimationFrame(tapFrame);
        tapFrame = requestAnimationFrame(() => { tapFrame = 0; finish(); });
      } else finish();
    };
    target.addEventListener('pointerdown', down);
    target.addEventListener('wheel', interruptFit, { passive: true });
    target.addEventListener('keydown', interruptFit);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    detailMap.afterGesture.current = callback => { transfer = callback; finish(); };
    map.on('zoomstart', () => {
      if (!needsStreets() || latest.current.mapRef.current || applyingCamera.current || resizing) return;
      warmStreetRenderer();
      void warmStreetSource();
    });
    // Leaflet keeps the touch sequence until the last finger lifts.
    // Forward fractional camera positions while the fingers are still down.
    map.on('move', event => {
      if (!('pinch' in event && event.pinch) || latest.current.fallback || applyingCamera.current) return;
      saveCamera();
      latest.current.onPinch?.();
    });
    // On desktop, let Leaflet animate without competing with WebGL context
    // creation. The workers are warm and moveend mounts the destination.
    // A prepared touch canvas can follow the known destination right away.
    map.on('zoomanim', event => {
      if (!isSheetViewport() || !needsStreets() || applyingCamera.current || resizing || Math.abs(event.zoom - overviewZoom) <= 0.01) return;
      saveCamera(event.center, event.zoom);
      detailMap.open();
    });
    let needsTiles = false;
    map.on('movestart', () => {
      moving = true;
      if (!resizing && !previewPan && !applyingCamera.current) latest.current.onUserMoveStart?.();
      needsTiles = !resizing && !applyingCamera.current;
    });
    map.on('move', event => {
      if (!needsTiles) return;
      // The full-resolution phone image already covers a pinch inward.
      // Keep neighbouring tile downloads out of the street renderer's way.
      if ('pinch' in event && event.pinch && artwork && map.getZoom() >= zoom) return;
      needsTiles = false;
      loadTiles();
    });
    map.on('moveend', () => {
      const camera = saveCamera();
      updatePins();
      moving = false;
      finish();
      if (resizing) return;
      if (!previewPan) latest.current.onMoveEnd({ overview, viewState: camera, originalEvent: applyingCamera.current ? undefined : true });
      applyingCamera.current = false;
      if (Math.abs(map.getZoom() - overviewZoom) > 0.01 || !coversView()) detailMap.open();
    });
    map.on('click', () => latest.current.onMapClick());
    const observer = new ResizeObserver(() => {
      resizing = true;
      map.invalidateSize({ pan: true, animate: false });
      if (artwork && (target.clientWidth > 430 || window.innerHeight > 940)) addTiles();
      if (latest.current.fallback) {
        map.setMinZoom(3);
        map.setMinZoom(map.getBoundsZoom(bounds, true));
        map.panInsideBounds(bounds, { animate: false });
      }
      resizing = false;
      if (!moving && !isSheetViewport() && latest.current.hasSearch && !coversView()) detailMap.open();
    });
    observer.observe(target);
    if (panel && !isSheetViewport()) observer.observe(panel);
    return () => {
      detailMap.overviewRef.current = null;
      cancelAnimationFrame(tapFrame);
      target.removeEventListener('pointerdown', down);
      target.removeEventListener('wheel', interruptFit);
      target.removeEventListener('keydown', interruptFit);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      detailMap.afterGesture.current = callback => callback();
      zoomGroupRef.current = null;
      leaflet.current = null;
      observer.disconnect();
      unsubscribe();
      removeStations();
      pins.remove();
      layers.remove();
      fillEdges.current = null;
      refresh.current = () => {};
      cancelOverviewZoom(map);
      map.remove();
      map.off();
    };
  }, []);
  useEffect(() => {
    const map = leaflet.current;
    if (!map || !props.panelHidden) return;
    if (isSheetViewport()) fillEdges.current?.();
    else if (!bounds.contains(map.getBounds())) props.detailMap.open();
  }, [props.panelHidden, props.detailMap]);
  useEffect(() => {
    const map = leaflet.current;
    if (!map || !props.district) return;
    const outline = L.geoJSON(props.district.geometry, {
      interactive: false,
      style: { color: '#d9382a', opacity: .82, weight: 2, fillOpacity: .07 },
    }).addTo(map);
    return () => { outline.remove(); };
  }, [props.district]);
  useEffect(() => {
    const map = leaflet.current;
    if (!map || !props.circle) return;
    const circle = L.geoJSON(props.circle.geometry, {
      interactive: false,
      style: { color: '#348fe3', opacity: .85, weight: 2, fillOpacity: .09 },
    }).addTo(map);
    return () => { circle.remove(); };
  }, [props.circle]);
  // Keep the destination pin in the uncovered part of the map even when
  // the street server is slow. Use the native overview zoom until handover.
  useLayoutEffect(() => {
    const id = props.selectedRestaurant?._id;
    const previous = previewId.current;
    previewId.current = id;
    if (!id || previous === id || props.fallback) return;
    // The parent restores the sheet scroll position in its layout effect.
    const frame = requestAnimationFrame(() => {
      const spot = latest.current.selectedRestaurant;
      if (!spot) return;
      const target = host.current;
      const frame = target?.closest<HTMLElement>('[data-map-frame]');
      // The sticky frame ends 12px below the sheet edge. Its size is stable
      // while the list hands scroll ownership to the new detail.
      const padding = target && frame && isPhoneViewport()
        ? phoneSpotPadding(target.clientHeight, Math.max(1, Math.min(frame.clientHeight, frame.getBoundingClientRect().bottom) - 12))
        : latest.current.getInitialCamera()?.padding;
      latest.current.detailMap.overviewRef.current?.flyTo({ center: [spot.lng, spot.lat], padding });
    });
    return () => cancelAnimationFrame(frame);
  }, [props.selectedRestaurant?._id, props.fallback]);
  useLayoutEffect(() => { refresh.current(); }, [props.displayedRestaurants, props.focusedRestaurantId, props.favoriteIds, props.savedLabel]);
  useEffect(() => {
    const map = leaflet.current;
    if (!props.fallback || !map) return;
    map.setMaxBounds(bounds);
    map.setMinZoom(map.getBoundsZoom(bounds, true));
    map.setMaxZoom(16);
    props.detailMap.ready(props.detailMap.overviewRef.current);
    return () => {
      props.detailMap.ready(null);
      if (leaflet.current) {
        map.setMaxBounds([]);
        map.setMinZoom(3);
        map.setMaxZoom(21);
      }
    };
  }, [props.fallback, props.detailMap]);
  useEffect(() => {
    const map = leaflet.current;
    if (!props.fallback || !map || !props.location) return;
    const point = L.latLng(props.location.lat, props.location.lng);
    const marker = L.circleMarker(point, { radius: 7, color: 'white', fillColor: '#2176bb', fillOpacity: 1 }).addTo(map);
    return () => { marker.remove(); };
  }, [props.fallback, props.location]);
  return <>
    <style>{LEAFLET_CSS}</style>
    <div ref={host} className={styles.overview} data-overview-map=""
      role="region" aria-label={props.locale === 'en' ? 'Interactive Berlin map' : 'Interaktive Berlin-Karte'} />
  </>;
}

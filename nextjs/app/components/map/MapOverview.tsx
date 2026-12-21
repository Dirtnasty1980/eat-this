'use client';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import * as L from 'leaflet';
import { currentTheme, subscribeTheme } from '@/lib/theme';
import { BERLIN_VIEW } from '@/lib/map/defaultView';
import { COMPACT_OPENING_MEDIA, OVERVIEW_GRID, overviewBounds, overviewAsset } from '@/lib/map/cityOverview';
import { transferPadding, type NavigationMap } from '@/lib/map/useDetailMap';
import type { InitialCamera } from '@/lib/map/useMapCamera';
import type { OpeningPlane } from './MapOpening';
import type { OverviewProps } from './LazyMapCanvasLayer';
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
  zoomGroupRef: RefObject<((lng: number, lat: number, zoom: number) => void) | null>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const applyingCamera = useRef(false);
  const fallback = useRef<NavigationMap | null>(null);
  const leaflet = useRef<L.Map | null>(null);
  const refresh = useRef<() => void>(() => {});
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
    const frame = plane?.takeCamera?.();
    if (plane) plane.controlled = true;
    const moved = frame && !selected && !savedCamera && !detailMap.requested && !latest.current.location;
    const zoom = moved
      ? OVERVIEW_GRID.zoom + 1 + Math.log2(frame.width / (OVERVIEW_GRID.columns * OVERVIEW_GRID.tileSize))
      : opening.zoom + 1;
    const map = L.map(target, {
      zoomControl: false, zoomSnap: 0, minZoom: 3, maxZoom: 21, attributionControl: false,
      zoomAnimation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      fadeAnimation: false, trackResize: false,
    });
    leaflet.current = map;
    fallback.current = {
      getContainer: () => target,
      getPitch: () => 0,
      getBearing: () => 0,
      resize: () => map.invalidateSize({ pan: true, animate: false }),
      flyTo(options) {
        const c = options.center;
        if (!c) return;
        const point = Array.isArray(c) ? L.latLng(c[1], c[0]) : L.latLng(c.lat, 'lng' in c ? c.lng : c.lon);
        if (!bounds.contains(point)) return;
        if (typeof options.padding === 'number') {
          const n = options.padding;
          padding = { top: n, left: n, right: n, bottom: n };
        } else padding = { ...padding, ...options.padding };
        const targetZoom = Math.min(16, (options.zoom ?? map.getZoom() - 1) + 1);
        applyingCamera.current = true;
        map.setView(map.unproject(map.project(point, targetZoom).subtract(offset()), targetZoom), targetZoom, { animate: false });
        applyingCamera.current = false;
      },
    };
    // Match the exact pixel under the viewport centre, including the sheet's
    // asymmetric padding. Leaflet's world is 256 * 2^zoom pixels across.
    const hostRect = target.getBoundingClientRect();
    const center = moved
      ? map.unproject(map.project(bounds.getNorthWest(), zoom).add([
          hostRect.left + hostRect.width / 2 - frame.left,
          hostRect.top + hostRect.height / 2 - frame.top,
        ]), zoom)
      : map.unproject(map.project([opening.latitude, opening.longitude], zoom).subtract(offset()), zoom);
    map.setView(center, zoom);
    const zoomGroupRef = latest.current.zoomGroupRef;
    zoomGroupRef.current = (lng, lat, targetZoom) => {
      const z = targetZoom + 1;
      const center = map.unproject(map.project([lat, lng], z).subtract(offset()), z);
      map.setView(center, z, { animate: false });
    };
    const tileUrl = () => overviewAsset(currentTheme(), '{x}-{y}.webp');
    const cityUrl = () => overviewAsset(currentTheme(), 'city.webp');
    const backing = L.imageOverlay(cityUrl(), bounds, { pane: 'tilePane', zIndex: 0 });
    backing.once('load', () => latest.current.onTilesReady());
    const nativeZoom = OVERVIEW_GRID.zoom + 1;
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
    let openingTileRequest: HTMLImageElement | undefined;
    let openingTileTimeout: number | undefined;
    function stopPrioritizingOpeningTile() {
      window.clearTimeout(openingTileTimeout);
      if (openingTileRequest) {
        openingTileRequest.onload = openingTileRequest.onerror = null;
        openingTileRequest = undefined;
      }
    }
    function addTiles() {
      stopPrioritizingOpeningTile();
      if (!map.hasLayer(tiles)) tiles.setUrl(tileUrl()).addTo(map);
    }
    function loadTiles() {
      if (!map.hasLayer(backing)) backing.setUrl(cityUrl()).addTo(map);
      addTiles();
    }
    function loadOpeningTiles() {
      const cameraCenter: L.LatLngTuple = [opening.latitude, opening.longitude];
      if (savedCamera || !plane?.hasAttribute('data-compact') ||
          !window.matchMedia(COMPACT_OPENING_MEDIA).matches || !bounds.contains(cameraCenter)) {
        addTiles();
        return;
      }
      // On a compact phone the centre tile covers most of the opening. Start it
      // first while the preview covers the edges and Leaflet installs its controls.
      const { x, y } = map.project(cameraCenter, nativeZoom).divideBy(OVERVIEW_GRID.tileSize).floor();
      openingTileRequest = new Image();
      openingTileRequest.onload = openingTileRequest.onerror = addTiles;
      openingTileRequest.src = overviewAsset(currentTheme(), `${x}-${y}.webp`);
      // A stalled image must leave room for the rest of the map to load.
      openingTileTimeout = window.setTimeout(addTiles, 750);
    }
    positionOpening();
    map.on('move zoom resize', positionOpening);
    // Replace the small opening preview with sharp local tiles after first paint.
    // The full-city backing is only needed for a pan or a missing tile.
    tiles.once('tileerror', loadTiles);
    if (!plane || moved) loadTiles();
    else if (!selected && !detailMap.requested && !latest.current.location) loadOpeningTiles();
    const unsubscribe = subscribeTheme(() => {
      if (map.hasLayer(backing)) backing.setUrl(cityUrl());
      if (map.hasLayer(tiles)) tiles.setUrl(tileUrl());
      else if (openingTileRequest) addTiles();
    });
    const pins = installOverviewPins(map, () => latest.current);
    const removeStations = addOverviewStations(map);
    function saveCamera() {
      const z = map.getZoom();
      const p = map.unproject(map.project(map.getCenter(), z).add(offset()), z);
      const camera = { longitude: p.lng, latitude: p.lat, zoom: z - 1, padding, viewportHeight: target.clientHeight };
      detailMap.overviewCamera.current = camera;
      return camera;
    }
    const initial = saveCamera();
    if (moved) {
      latest.current.onUserMoveStart?.();
      latest.current.onMoveEnd({ viewState: initial, originalEvent: true });
      if (Math.abs(zoom - opening.zoom - 1) > 0.01 || !bounds.contains(map.getBounds())) detailMap.open();
    }
    const updatePins = () => pins.update();
    refresh.current = updatePins;
    let resizing = false;
    let moving = false;
    const pointers = new Set<number>();
    let transfer: (() => void) | null = null;
    const finish = () => {
      if (moving || pointers.size || !transfer) return;
      const callback = transfer;
      transfer = null;
      callback();
    };
    const down = (event: PointerEvent) => { pointers.add(event.pointerId); };
    const up = (event: PointerEvent) => { pointers.delete(event.pointerId); finish(); };
    target.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    detailMap.afterGesture.current = callback => { transfer = callback; finish(); };
    map.on('movestart', () => {
      moving = true;
      if (!resizing && !applyingCamera.current) latest.current.onUserMoveStart?.();
      if (!resizing) loadTiles();
    });
    map.on('moveend', () => {
      const camera = saveCamera();
      updatePins();
      moving = false;
      finish();
      if (resizing) return;
      latest.current.onMoveEnd({ viewState: camera, originalEvent: applyingCamera.current ? undefined : true });
      const extent = map.getBounds();
      if (Math.abs(map.getZoom() - zoom) > 0.01 ||
          !bounds.contains(extent)) detailMap.open();
    });
    map.on('click', () => latest.current.onMapClick());
    const observer = new ResizeObserver(() => {
      resizing = true;
      map.invalidateSize({ pan: true, animate: false });
      if (latest.current.fallback) {
        map.setMinZoom(3);
        map.setMinZoom(map.getBoundsZoom(bounds, true));
        map.panInsideBounds(bounds, { animate: false });
      }
      resizing = false;
    });
    observer.observe(target);
    return () => {
      target.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      detailMap.afterGesture.current = callback => callback();
      zoomGroupRef.current = null;
      leaflet.current = null;
      observer.disconnect();
      unsubscribe();
      removeStations();
      pins.remove();
      refresh.current = () => {};
      stopPrioritizingOpeningTile();
      cancelOverviewZoom(map);
      map.remove();
      map.off();
    };
  }, []);
  useEffect(() => {
    const map = leaflet.current;
    if (!map || !props.district) return;
    const outline = L.geoJSON(props.district.geometry, {
      interactive: false,
      style: { color: '#d9382a', opacity: .82, weight: 2, fillOpacity: .07 },
    }).addTo(map);
    return () => { outline.remove(); };
  }, [props.district]);
  useEffect(() => { refresh.current(); }, [props.displayedRestaurants, props.focusedRestaurantId]);
  useEffect(() => {
    const map = leaflet.current;
    if (!props.fallback || !map) return;
    map.setMaxBounds(bounds);
    map.setMinZoom(map.getBoundsZoom(bounds, true));
    map.setMaxZoom(16);
    props.detailMap.ready(fallback.current);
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

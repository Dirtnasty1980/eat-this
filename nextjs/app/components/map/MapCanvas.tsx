'use client';
import 'maplibre-gl/dist/maplibre-gl.css';
import { forwardRef, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as maplibre from 'maplibre-gl';
import Map, {
  type MapRef,
  type ViewStateChangeEvent,
} from 'react-map-gl/maplibre';
import { currentTheme, subscribeTheme } from '@/lib/theme';
import { useCityBasemap } from './useCityBasemap';
import { resolveStreetTile } from '@/lib/map/streetSource';
import { STREET_GLYPHS } from '@/lib/map/streetTiles';
import { mapWorkerUrl } from './mapWorkerUrl';
import { isPhoneViewport } from '@/lib/map/viewport';
import { BERLIN_VIEW, SPOT_ZOOM } from '@/lib/map/defaultView';
import type { InitialCamera } from '@/lib/map/useMapCamera';

/* Both generated palettes share sources and layer IDs. MapLibre diffs the
   style in place, preserving camera, markers and transit overlays. */
const serverTheme = () => 'light' as const;
const movingRatio = () => Math.min(window.devicePixelRatio || 1, isPhoneViewport() ? 2 : 3);

// Bound the extra drawing buffer on large or memory-constrained phones.
function restingRatio(map: maplibre.Map) {
  const { clientWidth, clientHeight } = map.getContainer();
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  if (isPhoneViewport() && ((memory && memory <= 2) || clientWidth * clientHeight * ratio ** 2 > 4_000_000)) {
    return movingRatio();
  }
  return ratio;
}

// MapLibre stops its active gesture handlers on a buffer resize. Lower the
// density before the first touch reaches them and restore it only after idle.
function adaptResolution(map: maplibre.Map, resizing: { current: boolean }) {
  if (window.devicePixelRatio <= 2) return;
  const controller = new AbortController();
  const options = { passive: true, capture: true, signal: controller.signal };
  const host = map.getContainer();
  const pointers = new Set<number>();
  let timer: number | undefined;
  function setDensity(ratio: number) {
    if (map.getPixelRatio() === ratio || resizing.current) return;
    resizing.current = true;
    try {
      map.setPixelRatio(ratio);
    } finally {
      resizing.current = false;
    }
  }
  function sharpen() {
    window.clearTimeout(timer);
    if (pointers.size || map.isMoving() || map.getPixelRatio() === restingRatio(map)) return;
    timer = window.setTimeout(() => {
      if (!map.isMoving() && !pointers.size && host.isConnected) setDensity(restingRatio(map));
    }, 320);
  }
  function release(event: PointerEvent) {
    if (pointers.delete(event.pointerId)) sharpen();
  }
  host.addEventListener('pointerdown', event => {
    pointers.add(event.pointerId);
    window.clearTimeout(timer);
    if (pointers.size === 1) setDensity(movingRatio());
  }, options);
  host.addEventListener('wheel', () => {
    setDensity(movingRatio());
    sharpen();
  }, options);
  window.addEventListener('pointerup', release, options);
  window.addEventListener('pointercancel', release, options);
  window.addEventListener('blur', () => { pointers.clear(); sharpen(); }, options);
  map.on('idle', sharpen);
  map.once('remove', () => {
    controller.abort();
    window.clearTimeout(timer);
    map.off('idle', sharpen);
  });
}

const tileRequest = (url: string) =>
  /^https:\/\/tiles\.openfreemap\.org\/fonts\/Noto(?:%20| )Sans(?:%20| )Regular\/0-255\.pbf$/.test(url)
    ? { url: window.location.origin + STREET_GLYPHS }
    : resolveStreetTile(url, window.location.origin);

/* MapLibre 6 ships its worker separately. Let Webpack emit the module as an
   asset so the worker URL also resolves in the production bundle. */
maplibre.setWorkerUrl(mapWorkerUrl());

interface MapCanvasProps {
  /** Asked once, on mount: the camera that frames the spots on this canvas.
   *  `null` keeps the Berlin fallback. */
  getInitialCamera?: () => InitialCamera | null;
  openingSpot: boolean;
  onMapClick?: () => void;
  onUserMoveStart?: () => void;
  /* Fires once the basemap has actually painted. MapLibre's `load` is defined
     as "all necessary resources downloaded and the first visually complete
     rendering has occurred", which is exactly the moment the markers may show
     without floating on white. `error` counts too: if the style or the tiles
     never arrive, the caller still has to reveal them rather than sit on an
     empty map. */
  onFirstPaint?: () => void;
  onPreparePins?: () => void;
  onReady?: () => void;
  onStreetsReady?: () => void;
  onUnavailable?: (error: Error) => void;
  /* The camera came to rest. `originalEvent` is set for a user gesture and
     undefined for a flight — the list uses that to decide whether to follow. */
  onMoveEnd?: (e: ViewStateChangeEvent) => void;
  children?: React.ReactNode;
}

const MapCanvas = forwardRef<MapRef, MapCanvasProps>(
  ({ getInitialCamera, openingSpot, onMapClick, onUserMoveStart, onFirstPaint, onPreparePins, onReady, onStreetsReady, onUnavailable, onMoveEnd, children }, ref) => {
    const theme = useSyncExternalStore(subscribeTheme, currentTheme, serverTheme);
    /* Before the first frame, so the map opens on the spots instead of
       flying there from somewhere else. The canvas container already has its
       size — MapCanvasLayer mounts into the laid-out map wrap. */
    const [initialViewState] = useState(() => ({
      ...BERLIN_VIEW,
      ...getInitialCamera?.(),
    }));
    // Keep the vector layers off the intermediate zoom levels.
    const [stage, setStage] = useState<'loading' | 'flying' | 'streets'>(() =>
      openingSpot && initialViewState.zoom < SPOT_ZOOM ? 'loading' : 'streets'
    );
    useEffect(() => {
      if (stage === 'streets') return;
      if (!openingSpot) { setStage('streets'); return; }
      if (stage !== 'flying') return;
      // A cancelled or skipped flight may not fire a destination moveend.
      const timeout = window.setTimeout(() => setStage('streets'), 1200);
      return () => window.clearTimeout(timeout);
    }, [stage, openingSpot]);
    const basemap = useCityBasemap(theme, stage === 'streets', !!openingSpot);
    useEffect(() => {
      if (basemap.unavailable) onUnavailable?.(new Error('Street basemap unavailable'));
    }, [basemap.unavailable, onUnavailable]);
    const previousSize = useRef<{ width: number; height: number } | null>(null);
    const resizingBuffer = useRef(false);
    function sizeChanged(map: maplibre.Map) {
      const { clientWidth: width, clientHeight: height } = map.getContainer();
      const last = previousSize.current;
      previousSize.current = { width, height };
      if (!last || last.width !== width || last.height === height || !isPhoneViewport()) return;
      if (height > last.height && map.getSource('carto')) basemap.showBacking(map);
      if (!openingSpot || map.isMoving()) return;
      // Changing the canvas height moves its centre by half the difference.
      // Absorb it below the sheet, keeping even a manually panned map still.
      const padding = map.getPadding();
      map.setPadding({ ...padding, bottom: Math.max(0, (padding.bottom ?? 0) + height - last.height) });
    }
    return (
      <Map
        // Load MapLibre alongside this lazy surface. Without mapLib,
        // react-map-gl starts a second import only after this component mounts.
        mapLib={maplibre}
        pixelRatio={movingRatio()}
        ref={ref}
        initialViewState={initialViewState}
        style={{ width: '100%', height: '100%' }}
        mapStyle={basemap.style}
        transformRequest={tileRequest}
        // Zero forces synchronous placement of every label on each moving frame.
        fadeDuration={100}
        attributionControl={false}
        onClick={() => onMapClick?.()}
        onWheel={onUserMoveStart}
        onMoveStart={event => {
          if (resizingBuffer.current) return;
          if (event.originalEvent) onUserMoveStart?.();
        }}
        onMoveEnd={event => {
          if (resizingBuffer.current) return;
          if (stage !== 'streets' && (event.originalEvent || event.viewState.zoom >= SPOT_ZOOM)) {
            setStage('streets');
          }
          onMoveEnd?.(event);
        }}
        onRender={onPreparePins}
        onIdle={({ target }) => {
          if (!target.getLayer('street-names')) return;
          basemap.hideBacking(target);
          // Hiding the raster layers needs one more render. Wait for the
          // settled vector frame, including glyphs and symbol placement.
          if (onStreetsReady && target.loaded()) onStreetsReady();
        }}
        onResize={event => sizeChanged(event.target)}
        onLoad={event => {
          adaptResolution(event.target, resizingBuffer);
          sizeChanged(event.target);
          setStage(current => current === 'loading' ? 'flying' : current);
          onReady?.();
          onFirstPaint?.();
        }}
        onError={event => {
          if (!event.target) { onUnavailable?.(event.error); return; }
          basemap.handleError(event.target, 'sourceId' in event && typeof event.sourceId === 'string' ? event.sourceId : undefined);
          onFirstPaint?.();
        }}
        /* Zooming fast in and out must not leave patches of the map black. By
           default MapLibre drops every tile request still in flight when a zoom
           starts, so on a quick pinch the tiles never arrive; let them finish.
           And it keeps only about five zoom levels of the viewport's tiles — on
           a phone ~30 tiles, gone after one quick zoom out and back. Eight
           levels (~48 tiles) keeps them, at a memory cost a phone can carry;
           the tiles themselves sit in the HTTP cache for good (OpenFreeMap
           sends a ten-year max-age). */
        cancelPendingTileRequestsWhileZooming={false}
        maxTileCacheZoomLevels={8}
      >
        {children}
      </Map>
    );
  }
);

MapCanvas.displayName = 'MapCanvas';
export default MapCanvas;

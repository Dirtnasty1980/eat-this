'use client';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent } from 'react';
import type MapCanvasLayer from './MapCanvasLayer';
import type MapOverview from './MapOverview';
import { transferPadding, type DetailMap, type MapMove } from '@/lib/map/useDetailMap';
import styles from './MapOverview.module.css';
import MapOpening, { type OpeningPlane } from './MapOpening';
import { nearestPins } from './pinSpacing';
import type { MapRestaurant } from '@/lib/types';
import { MAP_ATTRIBUTION, PHONE_MEDIA } from '@/lib/map/cityOverview';
import { loadStreetLayer } from './loadStreetLayer';
import { checkStreetSupport, shouldPreparePhoneStreets, streetsUnsupported } from '@/lib/map/canWarmMap';
import { loadMapOverview } from './preloadMapSurface';
import { usePreviewPan } from './usePreviewPan';
import { afterOpeningPaint } from './afterOpeningPaint';
import { afterStreetFrame } from './afterStreetFrame';
import { warmSpotDetail } from './prepareSpotDetail';
import { phoneSheetPadding } from '@/lib/map/useMapCamera';
import { isPhoneViewport } from '@/lib/map/viewport';
import { currentTheme, syncThemeHint } from '@/lib/theme';

export type OverviewProps = Omit<ComponentProps<typeof MapCanvasLayer>, 'onMoveEnd'> & {
  previewSpot?: MapRestaurant;
  retryVersion?: number;
  hasSearch?: boolean;
  fitOpening?: boolean;
  panelHidden?: boolean;
  stylesUnavailable?: boolean;
  onRetry?: () => void;
  detailMap: DetailMap;
  onMoveEnd: (e: MapMove) => void;
  locale: string;
};

// Large touch targets can cover a neighbouring logo. Resolve this once per
// press so preloading and activation agree, even during a camera transition.
function touchedPins(pin: HTMLElement, x: number, y: number) {
  const surface = pin.closest('[data-overview-map], .maplibregl-map');
  const hits = new Map<string, HTMLElement>();
  for (const element of document.elementsFromPoint(x, y)) {
    const hit = element.closest<HTMLElement>('[data-spot-pin]');
    if (hit?.dataset.spotPin && surface?.contains(hit)) hits.set(hit.dataset.spotPin, hit);
  }
  if (hits.size < 2) return [pin.dataset.spotPin!];
  return nearestPins([...hits].map(([id, hit]) => ({
    id, rect: (hit.querySelector('img') ?? hit).getBoundingClientRect(),
  })), x, y);
}

export default function LazyMapCanvasLayer(props: OverviewProps) {
  const { detailMap, focusedRestaurantId, location } = props;
  const { open, ready } = detailMap;
  const [Overview, setOverview] = useState<typeof MapOverview | null>(null);
  const [Detail, setDetail] = useState<typeof MapCanvasLayer | null>(null);
  const loaded = useRef(false);
  const streetsReady = useRef(false);
  const pinching = useRef(false);
  const [liveZoom, setLiveZoom] = useState(false);
  const [tilesReady, setTilesReady] = useState(false);
  const [painted, setPainted] = useState(false);
  const [failure, setFailure] = useState<Error | null>(null);
  const [streetMode, setStreetMode] = useState(() => streetsUnsupported() ? 'unsupported'
    : shouldPreparePhoneStreets() && window.mapWebGL2Available ? 'preparing' : 'idle');
  const preparing = streetMode === 'preparing';
  const unsupported = streetMode === 'unsupported';
  const fallback = unsupported || !!failure;
  const container = useRef<HTMLDivElement>(null);
  const credit = useRef<HTMLDetailsElement>(null);
  usePreviewPan(props.previewSpot, painted ? props.mapRef : detailMap.overviewRef, painted || !!Overview, !!focusedRestaurantId, props.panelHidden);
  const automaticCredit = useRef(true);
  const collapseCredit = useCallback(() => {
    if (!automaticCredit.current || !credit.current) return;
    automaticCredit.current = false;
    credit.current.open = false;
  }, []);
  useEffect(() => {
    let timer: number;
    const schedule = () => {
      window.clearTimeout(timer);
      if (!document.hidden && automaticCredit.current) timer = window.setTimeout(collapseCredit, 5000);
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [collapseCredit]);

  const pointerStart = useRef<{ x: number; y: number; ids?: string[] } | null>(null);
  const zoomOverview = useRef<((lng: number, lat: number, zoom: number) => void) | null>(null);
  function handleMapClickCapture(event: MouseEvent) {
    if (!event.detail || !(event.target instanceof Element)) return;
    const start = pointerStart.current;
    pointerStart.current = null;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) {
      event.stopPropagation();
      return;
    }
    if (!start?.ids) return;
    const pin = event.target.closest<HTMLElement>('[data-spot-pin]');
    if (!pin) return;
    const { ids } = start;
    if (ids.length === 1) {
      if (ids[0] === pin.dataset.spotPin) return;
      event.preventDefault();
      event.stopPropagation();
      const spot = props.displayedRestaurants.find(item => item._id === ids[0]);
      if (spot) props.onRestaurantClick(spot);
      return;
    }
    const group = props.displayedRestaurants.filter(spot => ids.includes(spot._id));
    if (group.length < 2) return;

    const map = painted ? props.mapRef.current : null;
    const zoom = map?.getZoom() ?? detailMap.overviewCamera.current?.zoom;
    if (zoom == null || (!map && !zoomOverview.current)) return;
    event.preventDefault();
    event.stopPropagation();
    collapseCredit();
    const limit = Math.min(17, map?.getMaxZoom() ?? (fallback ? 15 : 17));
    if (zoom >= limit - 0.01 || group.every(spot => spot.lng === group[0].lng && spot.lat === group[0].lat)) {
      // Spots in the same building can share coordinates even at street level.
      const spot = group.find(item => item._id === ids[0]);
      if (spot) props.onRestaurantClick(spot);
      return;
    }
    const lng = group.reduce((sum, spot) => sum + spot.lng, 0) / group.length;
    const lat = group.reduce((sum, spot) => sum + spot.lat, 0) / group.length;
    const nextZoom = Math.min(zoom + 2.5, limit);
    if (map) map.easeTo({ center: [lng, lat], zoom: nextZoom,
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260 });
    else zoomOverview.current?.(lng, lat, nextZoom);
  }
  const wantsDetail = detailMap.requested || !!focusedRestaurantId || !!location;
  const [attempt, setAttempt] = useState(0);
  const [direct, setDirect] = useState(false);
  useEffect(() => {
    if (painted || Overview) return;
    let active = true;
    const intent = new AbortController();
    let timer: number | undefined;
    syncThemeHint(currentTheme());
    const plane = container.current?.querySelector<OpeningPlane>('[data-opening-plane]');
    const overview = () => {
      if (intent.signal.aborted) return;
      intent.abort();
      window.clearTimeout(timer);
      void loadMapOverview().then(module => {
        if (!active) return;
        const start = () => { if (active) setOverview(() => module.default); };
        if (plane?.whenReleased) plane.whenReleased(start);
        else start();
      }, reason => {
        if (active) { setFailure(reason); open(); }
      });
    };
    const cancel = afterOpeningPaint(() => {
      // A fresh phone document already supports native pan, zoom and links.
      // Keep that surface until WebGL paints instead of building the same
      // pins again in Leaflet. Restored cameras and deep links need Leaflet.
      if (!preparing || fallback || !plane?.hasGesture || plane.hasGesture() || window.location.search ||
          !matchMedia(PHONE_MEDIA).matches || !plane.querySelector('[data-phone-artwork]') ||
          plane.matches('[data-filtered], [data-resuming]')) {
        overview();
        return;
      }
      setDirect(true);
      for (const type of ['pointerdown', 'wheel', 'keydown', 'focusin', 'resize']) {
        window.addEventListener(type, overview, { signal: intent.signal, passive: true });
      }
      // A slow worker or tile request must still allow the full 2D controls.
      timer = window.setTimeout(overview, 1500);
    });
    return () => {
      active = false;
      cancel();
      intent.abort();
      window.clearTimeout(timer);
    };
  }, [open, attempt, preparing, fallback, Overview, painted]);

  useEffect(() => {
    if (streetMode !== 'idle' || wantsDetail) return;
    const resume = () => {
      if (streetsUnsupported()) setStreetMode('unsupported');
      else if (shouldPreparePhoneStreets()) setStreetMode(checkStreetSupport() ? 'preparing' : 'unsupported');
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    resume();
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [streetMode, wantsDetail]);
  const mountStreets = !unsupported && (wantsDetail || (preparing && !failure));
  useEffect(() => {
    if (!mountStreets) return;
    // Explicit detail requests can arrive before automatic preparation,
    // for example while offline or with data saving enabled.
    if (!preparing && isPhoneViewport() && !checkStreetSupport()) {
      setStreetMode('unsupported');
      return;
    }
    let active = true;
    void loadStreetLayer().then(module => {
      if (active) setDetail(() => module.default);
    }, reason => {
      if (active) setFailure(reason);
    });
    return () => { active = false; };
  }, [mountStreets, preparing, attempt]);

  const focusAfterHandover = useRef<string | null>(null);
  function revealDetail() {
    const focused = document.activeElement;
    if (focused?.closest('[data-overview-map]')) {
      focusAfterHandover.current = focused.getAttribute('data-spot-pin') ?? '';
    }
    setPainted(true);
  }
  // Focus only after React has removed inert from the street map.
  useLayoutEffect(() => {
    if (!painted || focusAfterHandover.current === null) return;
    const id = focusAfterHandover.current;
    focusAfterHandover.current = null;
    const map = props.mapRef.current;
    if (!map || (document.activeElement && document.activeElement !== document.body)) return;
    const pin = id && map.getContainer().querySelector<HTMLElement>(`[data-spot-pin="${CSS.escape(id)}"]`);
    (pin || map.getCanvas()).focus({ preventScroll: true });
  }, [painted, props.mapRef]);

  // Each overview move publishes a fresh camera. Once ready() applies a
  // queued search or filter, another idle event must not undo that fit.
  const transferredCamera = useRef<DetailMap['overviewCamera']['current']>(null);
  function syncOverviewCamera(duringPinch = false) {
    const camera = detailMap.overviewCamera.current;
    const map = props.mapRef.current;
    if (!camera || !map || camera === transferredCamera.current) return false;
    transferredCamera.current = camera;
    const { lng, lat } = map.getCenter();
    const height = map.getContainer().clientHeight;
    // On retry the fallback covers the entire phone, while the street canvas
    // ends behind the sheet. Use its actual height for the selected spot.
    const spot = attempt && isPhoneViewport() ? props.selectedRestaurant : null;
    const longitude = spot?.lng ?? camera.longitude;
    const latitude = spot?.lat ?? camera.latitude;
    const padding = spot ? phoneSheetPadding(height) : attempt ? transferPadding(camera, height) : camera.padding;
    const current = map.getPadding();
    if (Math.abs(lng - longitude) < 1e-8 && Math.abs(lat - latitude) < 1e-8 &&
        Math.abs(map.getZoom() - camera.zoom) < 1e-8 &&
        (['left', 'right', 'top', 'bottom'] as const).every(side => current[side] === (padding[side] ?? 0))) return false;
    map.jumpTo({ center: [longitude, latitude], zoom: camera.zoom, padding },
      duringPinch ? { overviewPinch: true } : undefined);
    return true;
  }
  function followPinch() {
    const map = props.mapRef.current;
    if (!streetsReady.current || !map || focusedRestaurantId || location || props.selectedRestaurant) return;
    if (!liveZoom) {
      // A prepared canvas can still be centred on the previous pan.
      // Only expose it once it has drawn the new camera.
      map.getMap().once('render', () => {
        if (pinching.current && props.mapRef.current === map) setLiveZoom(true);
      });
    }
    // If WebGL started at the current pinch position, jumpTo is a no-op.
    // The idle canvas still needs to emit the frame that reveals it.
    if (!syncOverviewCamera(true) && !liveZoom) map.getMap().triggerRepaint();
  }
  function onPinch() {
    if (!pinching.current) {
      pinching.current = true;
      open();
    }
    followPinch();
  }
  const cancelFrame = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancelFrame.current?.(), []);
  function onStreetsReady() {
    cancelFrame.current?.();
    cancelFrame.current = undefined;
    const map = props.mapRef.current?.getMap();
    // A first desktop zoom and the automatic phone handover both need a
    // finished GPU frame. A live pinch keeps tracking its original surface.
    if (map && !pinching.current && !streetsReady.current &&
        ((!isPhoneViewport() && !focusedRestaurantId && !props.selectedRestaurant && !location) ||
          (preparing && !wantsDetail && !props.hasSearch))) {
      cancelFrame.current = afterStreetFrame(map.getCanvas(), () => {
        cancelFrame.current = undefined;
        if (map.loaded() && !map.isMoving()) finishFrame.current();
      });
      return;
    }
    finishHandover();
  }
  // The timer can fetch Leaflet while the user is idle. Only an actual
  // gesture requires its camera before the street canvas can take over.
  function awaitingGesture() {
    return direct && !Overview && !failure &&
      container.current?.querySelector<OpeningPlane>('[data-opening-plane]')?.hasGesture?.();
  }
  function finishHandover() {
    if (!streetsReady.current) {
      streetsReady.current = true;
      if (pinching.current) followPinch();
      // Give a settled phone map the next gesture directly. activate() keeps
      // any gesture already in progress on its original surface.
      else if (preparing && !wantsDetail && isPhoneViewport() && !awaitingGesture()) open();
    }
    if (detailMap.navigationRef.current === props.mapRef.current) {
      detailMap.afterGesture.current(() => {
        if (!props.selectedRestaurant && !focusedRestaurantId && !location && syncOverviewCamera()) return;
        revealDetail();
      });
    }
  }
  const finishFrame = useRef(finishHandover);
  finishFrame.current = finishHandover;
  function activate() {
    if (awaitingGesture()) return;
    detailMap.afterGesture.current(() => {
      pinching.current = false;
      const moved = syncOverviewCamera();
      ready();
      // A spot flight must finish before the overview goes away.
      if (!Overview || (!props.selectedRestaurant && !focusedRestaurantId && !location &&
          !moved && streetsReady.current)) revealDetail();
    });
  }
  function onReady() {
    loaded.current = true;
    if (wantsDetail) activate();
  }
  // An idle phone may have finished the vector frame before the first pinch.
  const activatePrepared = useEffectEvent(() => {
    if (loaded.current && !detailMap.navigationRef.current) activate();
  });
  useEffect(() => {
    if (wantsDetail) activatePrepared();
    else if (Overview && preparing && streetsReady.current && isPhoneViewport()) open();
  }, [wantsDetail, Overview, preparing, open]);
  const mapRef = props.mapRef;
  const overviewCamera = detailMap.overviewCamera;
  const unavailable = useCallback((error: Error) => {
    cancelFrame.current?.();
    cancelFrame.current = undefined;
    const map = mapRef.current;
    if (map) {
      const { lng, lat } = map.getCenter();
      overviewCamera.current = { longitude: lng, latitude: lat, zoom: map.getZoom(), padding: map.getPadding(), viewportHeight: map.getContainer().clientHeight };
    }
    loaded.current = false;
    streetsReady.current = false;
    pinching.current = false;
    setLiveZoom(false);
    ready(null);
    setPainted(false);
    setTilesReady(false);
    setFailure(error);
    setDetail(null);
  }, [mapRef, overviewCamera, ready]);
  const initialCamera = () => detailMap.overviewCamera.current ?? props.getInitialCamera();
  const previousRetry = useRef(props.retryVersion);
  useEffect(() => {
    if (previousRetry.current === props.retryVersion) return;
    previousRetry.current = props.retryVersion;
    if (failure) {
      setFailure(null);
      setDetail(null);
      setAttempt(n => n + 1);
    }
  }, [failure, props.retryVersion]);

  // One background retry per outage. A new connection can recover a map
  // even if the first attempt failed while the device appeared online.
  const needsRetry = Boolean((failure && !painted) || props.stylesUnavailable);
  const retried = useRef(false);
  const { onRetry } = props;
  useEffect(() => {
    if (!needsRetry) {
      if (painted) retried.current = false;
      return;
    }
    if (!onRetry) return;
    let timer: number | undefined;
    const retry = () => {
      window.clearTimeout(timer);
      if (!navigator.onLine) return;
      retried.current = true;
      onRetry();
    };
    if (!retried.current && navigator.onLine) timer = window.setTimeout(retry, 2000);
    window.addEventListener('online', retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
    };
  }, [needsRetry, onRetry, painted]);

  const covered = !painted && (!!Overview || direct);
  return <div ref={container} data-live-zoom={liveZoom && !painted || undefined} onPointerDownCapture={event => {
    const { clientX: x, clientY: y, target } = event;
    pointerStart.current = { x, y };
    if (!(target instanceof Element)) return;
    const pin = target.closest<HTMLElement>('[data-spot-pin]');
    if (!pin) return;
    const ids = touchedPins(pin, x, y);
    pointerStart.current.ids = ids;
    if (ids.length > 1) return;
    const id = ids[0];
    const spot = props.displayedRestaurants.find(item => item._id === id);
    if (spot && focusedRestaurantId) warmSpotDetail(spot, event);
  }} onClickCapture={handleMapClickCapture}>
    {!painted && !tilesReady && <MapOpening spots={props.displayedRestaurants} fitOpening={props.fitOpening}
      selected={props.selectedRestaurant ?? props.displayedRestaurants.find(s => s._id === focusedRestaurantId) ?? null} interactive={!Overview} onSelect={props.onRestaurantClick} />}
    {!painted && Overview && <Overview {...props} zoomGroupRef={zoomOverview} onPinch={onPinch} onUserMoveStart={collapseCredit} fallback={fallback} onTilesReady={() => setTilesReady(true)} />}
    <div className={styles.creditDock} data-map-credit-dock="">
      <details ref={credit} open onFocus={() => { automaticCredit.current = false; }}
        onClick={() => { automaticCredit.current = false; }}>
        <summary aria-label={props.locale === 'en' ? 'Map credits' : 'Kartenquellen'}>
          <span aria-hidden="true">i</span>
        </summary>
        <div dangerouslySetInnerHTML={{ __html: MAP_ATTRIBUTION }} />
      </details>
    </div>
    {((unsupported && Overview) || needsRetry) && <span role="status" className={styles.noticeText}>
      {fallback ? (props.locale === 'en' ? 'Street detail unavailable.' : 'Straßendetails nicht verfügbar.')
        : (props.locale === 'en' ? 'Map styling could not be loaded.' : 'Die Kartendarstellung konnte nicht geladen werden.')}
    </span>}
    {Detail && (Overview || direct || wantsDetail) && <div inert={covered} className={styles.detail + (covered && !liveZoom ? ' ' + styles.pending : '')}>
      <Detail {...props} behindOverview={covered} onUserMoveStart={collapseCredit} getInitialCamera={initialCamera}
        onReady={onReady} onStreetsReady={painted ? undefined : onStreetsReady} onUnavailable={unavailable} />
    </div>}
  </div>;
}

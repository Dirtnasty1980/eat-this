'use client';
import { useCallback, useEffect, useRef, useState, type ComponentProps, type MouseEvent } from 'react';
import type MapCanvasLayer from './MapCanvasLayer';
import type MapOverview from './MapOverview';
import { transferPadding, type DetailMap, type MapMove } from '@/lib/map/useDetailMap';
import styles from './MapOverview.module.css';
import MapOpening, { type OpeningPlane } from './MapOpening';
import MapFilterPickerSheet from './MapFilterPickerSheet';
import type { MapRestaurant } from '@/lib/types';
import { MAP_ATTRIBUTION } from '@/lib/map/cityOverview';
import { loadStreetLayer } from './loadStreetLayer';
import { loadMapOverview } from './preloadMapSurface';
import { afterOpeningPaint } from './afterOpeningPaint';
import { currentTheme, syncThemeHint, type Theme } from '@/lib/theme';

export type OverviewProps = Omit<ComponentProps<typeof MapCanvasLayer>, 'onMoveEnd'> & {
  initialTheme?: Theme;
  retryVersion?: number;
  stylesUnavailable?: boolean;
  onRetry?: () => void;
  detailMap: DetailMap;
  onMoveEnd: (e: MapMove) => void;
  locale: string;
};

export default function LazyMapCanvasLayer(props: OverviewProps) {
  const { detailMap, focusedRestaurantId, location } = props;
  const { open, ready } = detailMap;
  const [Overview, setOverview] = useState<typeof MapOverview | null>(null);
  const [Detail, setDetail] = useState<typeof MapCanvasLayer | null>(null);
  const [tilesReady, setTilesReady] = useState(false);
  const [painted, setPainted] = useState(false);
  const [failure, setFailure] = useState<Error | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const credit = useRef<HTMLDetailsElement>(null);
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

  const pointerStart = useRef<{ x: number; y: number; touch: boolean } | null>(null);
  const zoomOverview = useRef<((lng: number, lat: number, zoom: number) => void) | null>(null);
  const [pinChoices, setPinChoices] = useState<MapRestaurant[]>([]);
  function handleMapClickCapture(event: MouseEvent) {
    if (!event.detail || !(event.target instanceof Element)) return;
    const start = pointerStart.current;
    pointerStart.current = null;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) {
      event.stopPropagation();
      return;
    }
    if (!start?.touch) return;
    const pin = event.target.closest<HTMLElement>('[data-spot-pin]');
    if (!pin || pin.getAttribute('aria-pressed') === 'true') return;
    // Hit-test only on tap. Panning and rendering need no collision index.
    const surface = pin.closest('[data-overview-map], .maplibregl-map');
    const ids = new Set<string>();
    for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
      const hit = element.closest<HTMLElement>('[data-spot-pin]');
      if (hit?.dataset.spotPin && surface?.contains(hit)) ids.add(hit.dataset.spotPin);
    }
    if (ids.size < 2) return;
    const group = props.displayedRestaurants.filter(spot => ids.has(spot._id));
    if (group.length < 2) return;

    const map = painted ? props.mapRef.current : null;
    const zoom = map?.getZoom() ?? detailMap.overviewCamera.current?.zoom;
    if (zoom == null || (!map && !zoomOverview.current)) return;
    event.preventDefault();
    event.stopPropagation();
    collapseCredit();
    const limit = Math.min(17, map?.getMaxZoom() ?? (failure ? 15 : 17));
    if (zoom >= limit - 0.01) {
      // Spots in the same building can share coordinates even at street level.
      setPinChoices(group);
      return;
    }
    const lng = group.reduce((sum, spot) => sum + spot.lng, 0) / group.length;
    const lat = group.reduce((sum, spot) => sum + spot.lat, 0) / group.length;
    const nextZoom = Math.min(zoom + 2.5, limit);
    if (map) map.easeTo({ center: [lng, lat], zoom: nextZoom, duration: 260 });
    else zoomOverview.current?.(lng, lat, nextZoom);
  }
  const wantsDetail = detailMap.requested || !!focusedRestaurantId || !!location;
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    syncThemeHint(currentTheme());
    // The geographic links work before hydration. Load Leaflet and its stylesheet
    // together so neither blocks the opening map or its links.
    const cancel = afterOpeningPaint(() => {
      void loadMapOverview().then(module => {
        if (!active) return;
        const plane = container.current?.querySelector<OpeningPlane>('[data-opening-plane]');
        const start = () => { if (active) setOverview(() => module.default); };
        if (plane?.whenReleased) plane.whenReleased(start);
        else start();
      }, reason => {
        if (active) { setFailure(reason); open(); }
      });
    });
    return () => { active = false; cancel(); };
  }, [open, attempt]);

  useEffect(() => {
    if (!wantsDetail) return;
    let active = true;
    void loadStreetLayer().then(module => {
      if (active) setDetail(() => module.default);
    }, reason => {
      if (active) setFailure(reason);
    });
    return () => { active = false; };
  }, [wantsDetail, attempt]);

  function onReady() {
    detailMap.afterGesture.current(() => {
      const camera = detailMap.overviewCamera.current;
      const map = props.mapRef.current;
      if (camera && map) {
        const padding = attempt ? transferPadding(camera, map.getContainer().clientHeight) : camera.padding;
        map.jumpTo({ center: [camera.longitude, camera.latitude], zoom: camera.zoom, padding });
      }
      ready();
      // Keyboard zoom keeps focus on the active renderer across the handover.
      const keyboardFocus = document.activeElement?.closest('[data-overview-map]');
      setPainted(true);
      if (keyboardFocus) requestAnimationFrame(() => props.mapRef.current?.getCanvas().focus({ preventScroll: true }));
    });
  }
  const mapRef = props.mapRef;
  const overviewCamera = detailMap.overviewCamera;
  const unavailable = useCallback((error: Error) => {
    const map = mapRef.current;
    if (map) {
      const { lng, lat } = map.getCenter();
      overviewCamera.current = { longitude: lng, latitude: lat, zoom: map.getZoom(), padding: map.getPadding(), viewportHeight: map.getContainer().clientHeight };
    }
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
  return <div ref={container} onPointerDownCapture={event => {
    pointerStart.current = { x: event.clientX, y: event.clientY, touch: event.pointerType === 'touch' };
  }} onClickCapture={handleMapClickCapture}>
    {!painted && !tilesReady && <MapOpening initialTheme={props.initialTheme} spots={props.displayedRestaurants}
      selected={props.selectedRestaurant ?? props.displayedRestaurants.find(s => s._id === focusedRestaurantId) ?? null} interactive={!Overview} onSelect={props.onRestaurantClick} />}
    {!painted && Overview && <Overview {...props} zoomGroupRef={zoomOverview} onUserMoveStart={collapseCredit} fallback={!!failure} onTilesReady={() => setTilesReady(true)} />}
    {pinChoices.length > 0 && <MapFilterPickerSheet
      title={props.locale === 'en' ? 'Choose a spot' : 'Spot auswählen'}
      closeAriaLabel={props.locale === 'en' ? 'Close' : 'Schließen'}
      items={pinChoices.map(spot => ({ value: spot._id, label: spot.name }))}
      selectedValue={null}
      onSelect={id => {
        const spot = pinChoices.find(candidate => candidate._id === id);
        if (spot) props.onRestaurantClick(spot);
      }}
      onClose={() => setPinChoices([])}
    />}
    <div className={styles.creditDock} data-map-credit-dock="">
      <details ref={credit} open onFocus={() => { automaticCredit.current = false; }}
        onClick={() => { automaticCredit.current = false; }}>
        <summary aria-label={props.locale === 'en' ? 'Map credits' : 'Kartenquellen'}>
          <span aria-hidden="true">i</span>
        </summary>
        <div dangerouslySetInnerHTML={{ __html: MAP_ATTRIBUTION }} />
      </details>
    </div>
    {(failure && !painted || props.stylesUnavailable) && <div role="status" className={styles.notice}>
      <span className={styles.noticeText}>
        {failure ? (props.locale === 'en' ? 'Street detail unavailable.' : 'Straßendetails nicht verfügbar.')
          : (props.locale === 'en' ? 'Map styling could not be loaded.' : 'Die Kartendarstellung konnte nicht geladen werden.')}
      </span>
      <button type="button" className="et-btn et-btn-paper et-btn-map-control" onClick={props.onRetry}>
        {props.locale === 'en' ? 'Reload map' : 'Karte neu laden'}
      </button>
    </div>}
    {Detail && <div inert={!painted && !!Overview} className={styles.detail + (!painted && Overview ? ' ' + styles.pending : '')}>
      <Detail {...props} onUserMoveStart={collapseCredit} getInitialCamera={initialCamera} onReady={onReady} onUnavailable={unavailable} />
    </div>}
  </div>;
}

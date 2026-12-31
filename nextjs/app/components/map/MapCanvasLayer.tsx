'use client';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Layer, Source } from 'react-map-gl/maplibre';
import type { DistrictArea } from '@/lib/map/districtArea';
import type { MapRef, ViewStateChangeEvent } from 'react-map-gl/maplibre';
import type { MapRestaurant } from '@/lib/types';
import type { UserLocation } from '@/lib/map';
import type { InitialCamera } from '@/lib/map/useMapCamera';
import MapCanvas from './MapCanvas';
import MapPinPlane from './MapPinPlane';
import { pinSizes } from './pinSpacing';
import RestaurantMarker from './RestaurantMarker';
import UserLocationMarker from './UserLocationMarker';
import TransitLayer from './TransitLayer';

/* A visible canvas waits for its first complete frame. Behind the interactive
   overview, build the marker batches while WebGL is loading the streets.

   Never trust that report to arrive: a dead CDN would otherwise leave a
   permanently empty map. This is the ceiling after which the pins show
   regardless. */
const FIRST_PAINT_FALLBACK_MS = 2500;

// Keep a dense first view responsive while the remaining pins mount.
const PIN_BATCH_SIZE = 16;

/* Only spots inside the viewport get a DOM marker, grown by this much on each
   side so a pan reveals markers that already exist rather than popping them in.
   0.6 of the viewport in each direction covers a fast flick between `moveend`
   events; the cost of being generous is a few dozen nodes, the cost of being
   tight is visible popping. */
const VIEWPORT_MARGIN = 0.6;

/* The entire react-map-gl / maplibre-gl surface — the canvas plus every
   marker — lives behind this single component so it can be code-split into
   one lazy chunk (see LazyMapCanvasLayer). The
   ~800 KB maplibre-gl bundle + its CSS then load only after /map mounts on
   the client, instead of blocking hydration of the SSR'd list/sheet. */
interface MapCanvasLayerProps {
  favoriteIds?: ReadonlySet<string>;
  savedLabel?: string;
  circle?: import('@/lib/map/distance').RadiusArea | null;
  district?: DistrictArea | null;
  mapRef: RefObject<MapRef | null>;
  onReady?: () => void;
  behindOverview?: boolean;
  onStreetsReady?: () => void;
  onUnavailable?: (error: Error) => void;
  getInitialCamera: () => InitialCamera | null;
  onMapClick: () => void;
  onUserMoveStart?: () => void;
  onMoveEnd: (e: ViewStateChangeEvent) => void;
  displayedRestaurants: MapRestaurant[];
  selectedRestaurant: MapRestaurant | null;
  onRestaurantClick: (r: MapRestaurant) => void;
  /** Der Spot, um den es gerade geht — offene Detailansicht oder offenes
   *  Must Eat. Sein Pin steht groß und mit Glanz über den anderen, damit auf
   *  der Karte sichtbar bleibt, welcher gemeint ist. `null` heißt: keine
   *  Detailansicht offen, alle Pins stehen gleich. */
  focusedRestaurantId: string | null;
  location: UserLocation | null;
}

export default function MapCanvasLayer({
  district,
  circle,
  favoriteIds,
  savedLabel,
  mapRef,
  onReady,
  behindOverview,
  onStreetsReady,
  onUnavailable,
  getInitialCamera,
  onMapClick,
  onUserMoveStart,
  onMoveEnd,
  displayedRestaurants,
  selectedRestaurant,
  onRestaurantClick,
  focusedRestaurantId,
  location,
}: MapCanvasLayerProps) {
  const [painted, setPainted] = useState(false);
  const paintedRef = useRef(false);
  const [bounds, setBounds] = useState<[number, number, number, number] | null>(null);
  const readBounds = useCallback((event?: { type: string }) => {
    if (event && 'overviewPinch' in event) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    const b = map.getBounds();
    const padX = (b.getEast() - b.getWest()) * VIEWPORT_MARGIN;
    const padY = (b.getNorth() - b.getSouth()) * VIEWPORT_MARGIN;
    const next: [number, number, number, number] = [
      b.getWest() - padX,
      b.getSouth() - padY,
      b.getEast() + padX,
      b.getNorth() + padY,
    ];
    setBounds((previous) =>
      previous && next.every((value, index) => value === previous[index]) ? previous : next
    );
  }, [mapRef]);

  const reveal = useCallback(() => {
    if (paintedRef.current) return;
    paintedRef.current = true;
    // Read before revealing: the lazy Map ref does not exist in our mount
    // effect. Revealing first would mount the entire catalogue, then remove
    // every offscreen marker in a second commit.
    readBounds();
    setPainted(true);
  }, [readBounds]);

  useEffect(() => {
    const id = window.setTimeout(reveal, FIRST_PAINT_FALLBACK_MS);
    return () => window.clearTimeout(id);
  }, [reveal]);

  /* Beim Must-Eat-Detail ist `selectedRestaurant` null, das Gericht gehört
     aber zu einem Spot — der steht dann genauso hervorgehoben. */
  const focusedRestaurant =
    selectedRestaurant ??
    (focusedRestaurantId
      ? displayedRestaurants.find((r) => r._id === focusedRestaurantId) ?? null
      : null);
  const focusedId = focusedRestaurant?._id ?? null;

  /* Refresh the padded window only when the camera settles. The first
     read is batched with reveal, before any markers mount. */
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    readBounds();
    map.on('moveend', readBounds);
    return () => {
      map.off('moveend', readBounds);
    };
  }, [mapRef, painted, readBounds]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    const container = map.getContainer();
    let current = '';
    /* Per zoom frame, but only a write when the rounded value moves. */
    const apply = () => {
      const { scale, art } = pinSizes(map.getZoom());
      if (scale + art === current) return;
      current = scale + art;
      container.style.setProperty('--map-pin-zoom', scale);
      container.style.setProperty('--map-art-scale', art);
    };
    apply();
    map.on('zoom', apply);
    return () => {
      map.off('zoom', apply);
    };
  }, [mapRef, painted]);

  /* Every spot is its own marker, no grouping, but only the ones near the
     viewport get a DOM node. The focused spot is filtered out here and re-added
     below, so it always paints last and over whatever sits beneath it. */
  const inView = useCallback(
    (r: MapRestaurant) =>
      !bounds ||
      (r.lng >= bounds[0] && r.lng <= bounds[2] && r.lat >= bounds[1] && r.lat <= bounds[3]),
    [bounds]
  );

  const pins = useMemo(
    () => displayedRestaurants.filter((r) => r._id !== focusedId && inView(r)),
    [displayedRestaurants, focusedId, inView]
  );

  // The hidden map can prepare larger batches without painting the pins.
  const preparing = behindOverview && !focusedRestaurant;
  const batchSize = preparing ? PIN_BATCH_SIZE * 2 : PIN_BATCH_SIZE;
  const [pinLimit, setPinLimit] = useState(batchSize);
  useEffect(() => {
    if (!painted || pinLimit >= pins.length) return;
    const frame = requestAnimationFrame(() => {
      startTransition(() => setPinLimit((limit) => limit + batchSize));
    });
    return () => cancelAnimationFrame(frame);
  }, [batchSize, painted, pinLimit, pins.length]);

  // The overview hands off input independently of the visible map. Keep
  // the projected pins mounted across those wrapper-only renders.
  const markerPlane = useMemo(() => {
    if (!painted || (!focusedRestaurant && !pins.length)) return null;
    return (
      <MapPinPlane mapRef={mapRef} origin={focusedRestaurant ?? pins[0]}>
        {pins.slice(0, pinLimit).map((restaurant, i) => (
          <RestaurantMarker
            key={restaurant._id}
            restaurant={restaurant}
            savedLabel={favoriteIds?.has(restaurant._id) ? savedLabel : undefined}
            isSelected={false}
            tabStop={!focusedRestaurant && i === 0}
            onClick={onRestaurantClick}
          />
        ))}
        {focusedRestaurant && (
          <RestaurantMarker
            key={focusedRestaurant._id}
            restaurant={focusedRestaurant}
            savedLabel={favoriteIds?.has(focusedRestaurant._id) ? savedLabel : undefined}
            isSelected
            tabStop
            onClick={onRestaurantClick}
          />
        )}
      </MapPinPlane>
    );
  }, [painted, focusedRestaurant, pins, pinLimit, mapRef, onRestaurantClick, favoriteIds, savedLabel]);

  return (
    <MapCanvas
      ref={mapRef}
      getInitialCamera={getInitialCamera}
      openingSpot={!!selectedRestaurant}
      onMapClick={onMapClick}
      onUserMoveStart={onUserMoveStart}
      onMoveEnd={event => {
        if (!('overviewPinch' in event || 'previewPan' in event)) onMoveEnd(event);
      }}
      onReady={() => {
        // A fast tile cache can beat the last batch, especially on zoom-out.
        // Commit any remaining pins in the same update as the handover.
        if (preparing && pinLimit < pins.length) setPinLimit(pins.length);
        onReady?.();
      }}
      onStreetsReady={onStreetsReady}
      onUnavailable={onUnavailable}
      onFirstPaint={reveal}
      onPreparePins={preparing && !painted ? reveal : undefined}
    >
      {/* Die U- und S-Bahnhöfe. Immer an, nicht erst bei offener
          Detailansicht: sie sind auch beim Stöbern die Antwort auf „wo ist
          das?", und ein Netz, das erst beim Auswählen erscheint, müsste bei
          jedem Auswählen neu gelesen werden. */}
      {district && (
        <Source id="selected-district" type="geojson" data={district.geometry}>
          <Layer id="district-tint" type="fill" paint={{ 'fill-color': '#d9382a', 'fill-opacity': .07 }} />
          <Layer id="district-border" type="line" layout={{ 'line-join': 'round' }}
            paint={{ 'line-color': '#d9382a', 'line-opacity': .82, 'line-width': 2 }} />
        </Source>
      )}
      {circle && (
        <Source id="nearby-radius" type="geojson" data={circle.geometry}>
          <Layer id="radius-tint" type="fill" paint={{ 'fill-color': '#348fe3', 'fill-opacity': .09 }} />
          <Layer id="radius-edge" type="line" layout={{ 'line-join': 'round' }}
            paint={{ 'line-color': '#348fe3', 'line-opacity': .85, 'line-width': 2 }} />
        </Source>
      )}
      <TransitLayer spots={displayedRestaurants} />
      {markerPlane}
      {location && <UserLocationMarker location={location} />}
    </MapCanvas>
  );
}

import { useCallback, useEffect, useRef } from 'react';
import type { DistrictArea } from './districtArea';
import type { DetailMap } from './useDetailMap';
import type { MapRestaurant } from '@/lib/types';
import { flyToSpots, MIN_FIT_SPACE_PX, SAVED_SET_MAX_ZOOM } from './cameraFit';
import { phoneSearchHeight } from './phoneSearchPanel';
import { isLandscapePanelViewport, isPhoneViewport, isSheetViewport } from './viewport';
import type { InitialCamera, useMapCamera } from './useMapCamera';

/* How long the search query has to hold still before the camera follows it.
   Long enough that typing "kreuzberg" flies once rather than once per letter,
   short enough that the move still reads as the answer to what was typed; at
   450 ms the wait reads as lag. */
const SEARCH_REFIT_DELAY_MS = 300;

type Camera = ReturnType<typeof useMapCamera>;

interface Args {
  radiusPoints?: { lat: number; lng: number }[];
  district: DistrictArea | null | undefined;
  narrowedDistrict: boolean;
  run: DetailMap['run'];
  navigationRef: DetailMap['navigationRef'];
  manual: { readonly current: InitialCamera | null };
  refitOnResize: boolean;
  savedOnly: boolean;
  getFlyPaddingRef: Camera['getFlyPaddingRef'];
  initialCamera: Camera['initialCamera'];
  /** The spots the map draws under the current filters. */
  displayedRestaurants: MapRestaurant[];
  /** The structured filters as one string; a change refits the camera. */
  filterKey: string;
  search: string;
  searchTermsLoaded?: boolean;
  /** A detail is open: its pin keeps the camera, no refit. */
  detailOpen: boolean;
}

/** Moves the camera onto the result set whenever the filters or the search change it. */
export function useMapCameraRefit({
  district,
  narrowedDistrict,
  radiusPoints,
  run,
  navigationRef,
  manual,
  refitOnResize,
  savedOnly,
  getFlyPaddingRef,
  initialCamera,
  displayedRestaurants,
  filterKey,
  search,
  searchTermsLoaded,
  detailOpen,
}: Args) {
  // A new GPS fix updates membership without pulling the map away mid-pan.
  const radiusRef = useRef(radiusPoints);
  radiusRef.current = radiusPoints;
  const displayedRestaurantsRef = useRef(displayedRestaurants);
  displayedRestaurantsRef.current = displayedRestaurants;

  /* Move the camera onto a match set. Shared by the structured-filter refit
     and the search refit below. */
  const fitCameraToSpots = useCallback(
    (list: MapRestaurant[], resizing = false) => {
      // A late district deep link must never take the camera from a spot.
      const circle = radiusRef.current;
      if (detailOpen || district === undefined || (!district && !circle && !list.length)) return;
      // Reframe the visible layer immediately during rotation, including
      // while streets load. Saved spots need the closer street zoom.
      const allowOverview = !savedOnly && (resizing || (!!search.trim() && !isSheetViewport()));
      // Apply a pending phone fit directly under the interactive overview.
      const behindOverview = isPhoneViewport() && !navigationRef.current;
      run(map => {
        if (resizing && (manual.current || document.querySelector('[data-spot-preview]'))) return;
        /* Closing a phone detail expands the CSS container from the compact peek
           back to 100dvh. Resize synchronously before applying list padding;
           MapLibre's ResizeObserver otherwise updates one tick later and briefly
           tries to fit the large list bounds into the old 170–215px transform. */
        map.resize();
        // A picker can still be restoring document scroll. Fit for the target
        // panel height so the bottom pins clear the first result.
        const phone = isPhoneViewport();
        const sheet = phone && search.trim() ? document.querySelector('[data-map-sheet]') : null;
        const padding = resizing
          ? getFlyPaddingRef.current()
          : getFlyPaddingRef.current(phone ? 'mid' : undefined, sheet ? phoneSearchHeight(sheet) : undefined);
        // A district link supplies every spot in the district. For a short
        // filtered list frame only the actual matches, keeping the outline.
        const matches = displayedRestaurantsRef.current;
        const closeUp = !circle && district && narrowedDistrict && matches.length > 0 && matches.length <= 6;
        const points = circle ?? (closeUp ? matches : district ? [...district.points, ...list] : list);
        let frame = padding;
        if (closeUp && phone && !savedOnly && !isLandscapePanelViewport()) {
          // Keep the last logo above the credits. Short screens can borrow
          // some of the space above the first logo without losing the fit.
          const spare = map.getContainer().clientHeight - padding.top - padding.bottom - MIN_FIT_SPACE_PX;
          if (spare >= 0) {
            const extra = Math.min(32, spare + 18);
            frame = { ...padding, top: padding.top - Math.max(0, extra - spare), bottom: padding.bottom + extra };
          }
        }
        flyToSpots(map, points, frame, {
          duration: resizing || behindOverview || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500,
          maxZoom: savedOnly ? SAVED_SET_MAX_ZOOM : undefined,
        });
      }, allowOverview);
    },
    [run, navigationRef, manual, getFlyPaddingRef, savedOnly, district, narrowedDistrict, detailOpen, search]
  );

  // Width changes include rotation and switching between sheet and sidebar.
  // Ignore phone browser chrome and keyboards that only change the height.
  useEffect(() => {
    if (!refitOnResize || detailOpen) return;
    let width = window.innerWidth;
    let frame = 0;
    const resize = () => {
      if (width === window.innerWidth && isSheetViewport()) return;
      width = window.innerWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!manual.current && !document.querySelector('[data-spot-preview]')) {
          fitCameraToSpots(displayedRestaurantsRef.current, true);
        }
      });
    };
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
    };
  }, [refitOnResize, detailOpen, manual, fitCameraToSpots]);

  /* Asked once by MapCanvas before its first frame: frame the spots on the
     canvas as laid out. mapRef is empty then, so measure the layer the
     canvas fills. */
  const getInitialCamera = useCallback(() => {
    const layer = document.querySelector<HTMLElement>('[data-live-map-layer]');
    if (!layer) return null;
    return initialCamera(displayedRestaurantsRef.current, {
      width: layer.clientWidth,
      height: layer.clientHeight,
    });
  }, [initialCamera]);
  /* The filter set the camera was last fitted to. The effect also re-runs when
     a detail opens or closes (it has to, to skip the open one), but a close is
     not a filter change: refitting there would frame the whole catalogue again
     over whatever the close handler has just flown to. Only a filter that
     differs from the last fitted one refits — on the change itself, or on close
     if it changed while a detail was open. */
  const lastFittedFilterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (detailOpen || district === undefined) return;
    if (filterKey === lastFittedFilterKeyRef.current) return;
    const fit = () => {
      lastFittedFilterKeyRef.current = filterKey;
      fitCameraToSpots(displayedRestaurantsRef.current);
    };
    if (navigationRef.current) {
      fit();
      return;
    }
    // The chips, list and pins already show the filter result. Before
    // starting the street renderer, let consecutive chip taps settle.
    const timer = window.setTimeout(fit, SEARCH_REFIT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [filterKey, detailOpen, fitCameraToSpots, navigationRef, district]);

  /* Search refit: pins get a DOM node only near the current camera, so a match
     far from the view would sit invisible next to a filled list.

     Dropping the query refits too, immediately: the camera is parked on
     whatever the search flew to. Same target the structured filters use: the
     matches under the other filters, without filters all of Berlin.

     Debounced on the way in, not on the way out: typing is a stream of
     intermediate states, clearing is one deliberate act.

     Returning from a detail restores the previous camera. Repeating an
     already applied search would move that camera behind the preview. */
  const fittedSearch = useRef({ query: '', loaded: searchTermsLoaded });
  useEffect(() => {
    if (detailOpen || district === undefined) return;
    const query = search.trim();
    const previous = fittedSearch.current;
    if (query === previous.query && (!query || previous.loaded === searchTermsLoaded)) return;
    const fit = () => {
      fittedSearch.current = { query, loaded: searchTermsLoaded };
      fitCameraToSpots(displayedRestaurantsRef.current);
    };
    if (!query) {
      fit();
      return;
    }
    const timer = window.setTimeout(fit, SEARCH_REFIT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search, searchTermsLoaded, detailOpen, fitCameraToSpots, district]);

  return { fitCameraToSpots, getInitialCamera };
}

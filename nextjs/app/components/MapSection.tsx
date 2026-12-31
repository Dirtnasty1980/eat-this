'use client';
import { useRef, useState, useMemo, useCallback, useEffect, useLayoutEffect } from 'react';
import { prepareSpotDetail } from './map/prepareSpotDetail';
import type { MapRef } from 'react-map-gl/maplibre';
import type { MapRestaurant, MapMustEat, MapCategory } from '@/lib/types';
import {
  useUserLocation,
  useMapFilters,
  useMapSheet,
  useMapDeepLinks,
  useMapFilterUrl,
  buildPeekMustEatMap,
} from '@/lib/map';
import { useTranslation } from '@/lib/i18n';
import { useDetailMap, type MapMove } from '@/lib/map/useDetailMap';
import { radiusArea, type MapRadius } from '@/lib/map/distance';
import { useMapResume, filterIdentity } from '@/lib/map/useMapResume';
import { useMapLocationFollow } from '@/lib/map/useMapLocationFollow';
import { revealPhoneSearch } from '@/lib/map/phoneSearchPanel';
import { useMapListAnchor, useMapListReturn } from '@/lib/map/useMapListReturn';
import { useMapAccount } from '@/lib/map/useMapAccount';
import MapSectionBody from './map/MapSectionBody';
import type { InitialMapData } from '@/lib/map/server-initial-map-data';
import { unpackMapDocument, type MapDocumentData } from '@/lib/map/mapDocument';
import { dropLowered, mapStripLine } from '@/lib/map/sheetSlide';
import { trackEvent } from '@/lib/analytics';
import { pollUntilMapReady } from '@/lib/map/pollUntilMapReady';
import { basemapTileTemplate, preloadSpotTiles } from '@/lib/map/tilePreload';
import { berlinNow } from '@/lib/map/openingHours';
import {
  phoneListMidVisiblePx,
  type DetailOrigin,
} from '@/lib/map/phoneSheetSnaps';
import {
  isRowReturnFlight,
  listFollowsMove,
  ROW_RETURN_FLIGHT,
  sameCenter,
  visibleSpotIds,
  type ListCenter,
  type ListSurface,
} from '@/lib/map/listCenter';
import { isPhoneViewport, isSheetViewport } from '@/lib/map/viewport';
import { useDistrictArea } from '@/lib/map/useDistrictArea';
import { useMapCamera } from '@/lib/map/useMapCamera';
import { useMapStarterPrompt } from '@/lib/map/useMapStarterPrompt';
import { useDetailSelection, type DetailOpeners } from '@/lib/map/useDetailSelection';
import { useMapViewportVars } from '@/lib/map/useMapViewportVars';
import { useMapWindowScrollKeeper } from '@/lib/map/useMapWindowScrollKeeper';
import { useDesktopPanelHidden } from '@/lib/map/useDesktopPanelHidden';
import { isDefaultFilterState, type MapFilterState } from '@/lib/map/mapFilterParams';
import { useMapCameraRefit } from '@/lib/map/useMapCameraRefit';

interface Props {
  isActive?: boolean;
  initialMapData?: InitialMapData | MapDocumentData;
  /**
   * Server render time (epoch ms): open spots sort first on server and client
   * alike, so rows do not reshuffle on hydration.
   */
  renderedAt?: number;
  earlySearch?: boolean;
  initialFilters?: MapFilterState;
  initialRestaurantSlug?: string | null;
  initialMustEatId?: string | null;
}

export default function MapSection({
  isActive = false,
  initialMapData: initial,
  renderedAt,
  earlySearch,
  initialFilters,
  initialRestaurantSlug = null,
  initialMustEatId = null,
}: Props) {
  const initialMapData = useMemo(() => initial && 'spots' in initial ? unpackMapDocument(initial) : initial, [initial]);
  const orderedAt = useMemo(
    () => (renderedAt === undefined ? undefined : berlinNow(new Date(renderedAt))),
    [renderedAt]
  );
  const mapRef = useRef<MapRef>(null);
  const detailMap = useDetailMap(mapRef);
  const mapTrackedRef = useRef(false);
  const { t } = useTranslation();

  const {
    uid, guest, cardViewerKey, restaurants, mustEats, categories,
    revealedMustEatIds, unlockedIds, favoriteIds, favoritesLoading, toggleFavorite, userTier, reveal,
    loading: mapDataLoading, error: mapDataError, refetch: refetchMapData,
  } = useMapAccount(initialMapData);
  const initialRestaurant = useMemo(() => {
    if (!initialRestaurantSlug || !initialMapData) return null;
    return (
      initialMapData.restaurants.find((restaurant) => restaurant.slug === initialRestaurantSlug) ??
      null
    );
  }, [initialMapData, initialRestaurantSlug]);
  const initialMustEat = useMemo(() => initialMustEatId
    ? initialMapData?.mustEats.find(card => card._id === initialMustEatId) ?? null
    : null, [initialMapData, initialMustEatId]);
  const initialDetail = Boolean(initialRestaurant || initialMustEat);
  const geolocation = useUserLocation();
  const { location, loading: locating, error: locationError } = geolocation;

  useEffect(() => {
    if (!isActive || mapTrackedRef.current) return;
    mapTrackedRef.current = true;
    trackEvent('map_opened', { tier: userTier });
  }, [isActive, userTier]);

  // The sheet's swipe-down dismiss goes through a ref pointed at the right
  // close handler (restaurant vs must-eat).
  const dismissDetailRef = useRef<() => void>(() => {});
  const dismissDetail = useCallback(() => {
    dismissDetailRef.current();
  }, []);

  const {
    handleRef,
    contentRef,
    setContentRef,
    setHeaderRef,
    snap,
    setSnap,
    dragging,
    reapplySnap,
    sheetView,
    setSheetView,
    sheetElRef,
    setSheetRef,
  } = useMapSheet(dismissDetail, initialDetail ? 'detail' : 'list');

  // Read by the popstate listener, which must not close over a stale sheetView.
  const sheetViewRef = useRef(sheetView);
  sheetViewRef.current = sheetView;

  const scrollListToAnchor = useMapListAnchor(sheetElRef);

  /* Die Sheet aus dem Weg räumen, wie es ein Tipp auf die Karte tut: das Detail
     auf peek, die Telefon-Liste auf ihre Ruhelage. */
  const collapseSheetToPeek = useCallback(() => {
    if (isPhoneViewport() && sheetView === 'list') {
      scrollListToAnchor('peek');
      return;
    }
    /* The phone restaurant detail is window-scrolled; its map stop is scroll 0,
       and the snap below does not move in-flow sheets. */
    if (isPhoneViewport() && sheetElRef.current?.dataset.detailKind === 'restaurant') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (snap !== 'peek') {
      setSnap('peek');
      reapplySnap('peek');
    }
  }, [sheetView, snap, setSnap, reapplySnap, scrollListToAnchor, sheetElRef]);

  /* Bei offenem Detail über der Karte räumt der erste Tipp auf die Karte nur
     weg, auch wenn er einen Pin trifft: Es gibt keinen Vorhang, und ein Wegtipp
     träfe sonst regelmäßig einen fremden Pin. Nur auf Mobil und nur, solange
     die Sheet nicht schon auf peek steht. */
  const mapTapOnlyDismisses = useCallback(
    (origin: DetailOrigin) =>
      origin === 'map' && sheetView === 'detail' && snap !== 'peek' && isSheetViewport(),
    [sheetView, snap]
  );

  const [savedOnly, setSavedOnly] = useState(false);
  const catalogue = useMemo(
    () => savedOnly ? restaurants.filter((r) => favoriteIds.has(r._id)) : restaurants,
    [savedOnly, restaurants, favoriteIds]
  );

  /* Where the map is looking once the user has moved it; the list sorts by
     distance to it from then on (lib/map/listCenter.ts). Null until the first
     gesture, so the first paint keeps the curated order. */
  const [listCenter, setListCenter] = useState<ListCenter | null>(null);
  const listFollowsMapRef = useRef(false);
  const [areaIds, setAreaIds] = useState<ReadonlySet<string> | null>(null);
  const [chosenRadius, setChosenRadius] = useState<MapRadius | null>(null);
  const canUseRadius = Boolean(location && geolocation.permitted);
  const radius = canUseRadius ? chosenRadius : null;
  useEffect(() => {
    if (!canUseRadius) setChosenRadius(null);
  }, [canUseRadius]);
  const [areaPending, setAreaPending] = useState(false);
  const lastSurface = useRef<ListSurface | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const {
    category,
    searchTermsLoaded,
    setCategory,
    search,
    setSearch,
    suggest,
    suggestTerms,
    alternatives,
    bezirk,
    setBezirk,
    price,
    setPrice,
    openOnly,
    setOpenOnly,
    bezirkNames,
    priceBucketIds,
    openAt,
    optionCounts,
    radiusCounts,
    displayedRestaurants,
    outsideArea,
    listRestaurants,
  } = useMapFilters({
    restaurants: catalogue, areaIds, radius, mustEats, location, listCenter: radius ? null : listCenter,
    orderedAt, searchOpen, initialFilters,
    deferredSearch: initial && 'spots' in initial && initial.deferredSearch && restaurants === initialMapData?.restaurants,
  });

  const detailOpenersRef = useRef<DetailOpeners>({ restaurant: () => {}, mustEat: () => {} });
  const {
    selectedRestaurant,
    setSelectedRestaurant,
    selectedMustEat,
    setSelectedMustEat,
    openRelated,
    relatedParent,
    cardParent,
    closeCard,
    viewCardRestaurant,
    mustEatPagerAdjacent,
    mustEatPagerPosition,
    mustEatCollection,
    detailEntryPushedRef,
    detailClosedBySearchRef,
    listAnchorPendingRef,
  } = useDetailSelection({
    isActive,
    initialRestaurant,
    initialMustEat,
    sheetView,
    restaurants,
    mustEats,
    unlockedIds,
    scrollListToAnchor,
    dismissDetailRef,
    openRef: detailOpenersRef,
  });
  useMapStarterPrompt({
    active: isActive,
    guest,
    spotId: selectedRestaurant?._id ?? selectedMustEat?.restaurant._id ?? null,
    detailOpen: sheetView === 'detail',
  });

  const { desktopPanelHidden, desktopPanelHiddenRef, setDesktopPanelHidden } =
    useDesktopPanelHidden();

  const snapRef = useRef(snap);
  snapRef.current = snap;
  /* Snap requested by an open handler (pin tap → 'peek', otherwise 'full').
     Null for paging, which keeps the current position. */
  const pendingDetailSnapRef = useRef<'full' | 'peek' | null>(null);
  /* Phones: where the list's top edge stood when a restaurant was opened from
     it; the detail opens at that height instead of dropping to its resting
     stop. */
  const detailOpenTopRef = useRef<number | null>(null);

  useMapViewportVars(isActive);

  useLayoutEffect(() => {
    if (sheetView !== 'detail') return;
    if (!isSheetViewport()) return;
    if (isPhoneViewport()) {
      /* Ein frisch geöffnetes Detail startet oben im Dokument; ein
         Blätterschritt nicht, sonst parkt jeder Nachbar den Leser wieder auf
         der Karte. */
      const opened = pendingDetailSnapRef.current !== null;
      pendingDetailSnapRef.current = null;
      const keepTop = detailOpenTopRef.current;
      detailOpenTopRef.current = null;
      if (!opened) return;
      /* A spot opened from the lowest stop must show its photo, name and
         district, and at scroll 0 the jump below fires no scroll. */
      dropLowered();
      const sheet = selectedMustEat?._id ? null : sheetElRef.current;
      if (keepTop == null || !sheet) {
        /* Instant, not smooth: the search's keyboard hold reads scrollY right
           after this and would put the old depth back mid-scroll. */
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      const restTop = sheet.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: Math.max(0, Math.round(restTop - keepTop)), behavior: 'instant' });
      return;
    }
    const requested = pendingDetailSnapRef.current;
    pendingDetailSnapRef.current = null;
    /* Paging keeps the user's position ('mid' is a list leftover and becomes
       'full'). */
    const target = requested ?? (snapRef.current === 'peek' ? 'peek' : 'full');
    setSnap(target);
    reapplySnap(target);
  }, [sheetView, selectedRestaurant?._id, selectedMustEat?._id, setSnap, reapplySnap, sheetElRef]);

  const filters = { category, bezirk, price, openOnly, savedOnly, search };
  const filterKey = filterIdentity(filters);
  const panelHiddenBeforeDetailRef = useRef(false);
  const { focusId: listFocusId, remember: rememberListReturn, returnToRow, getOrigin: getDetailOrigin, departureTop } = useMapListReturn({
    sheetView,
    initialDetail,
    sheetElRef,
    contentRef,
    filterKey: filterKey + (areaIds ? JSON.stringify([...areaIds]) : radius ?? ''),
    listCenter,
    history: { detailEntryPushedRef, detailClosedBySearchRef, listAnchorPendingRef },
    scrollToAnchor: scrollListToAnchor,
  });

  const restaurantMustEats = useMemo(() => {
    if (!selectedRestaurant) return [];
    return mustEats.filter((m) => m.restaurant._id === selectedRestaurant._id);
  }, [mustEats, selectedRestaurant]);

  const primaryMustEats = useMemo(
    () => buildPeekMustEatMap(mustEats, unlockedIds),
    [mustEats, unlockedIds]
  );

  const {
    flyToSpot,
    getFlyPadding,
    getFlyPaddingRef,
    initialCamera,
    detailFlyPadding,
    pinTapFlyPadding,
    phoneDetailFlyPadding,
    rememberCamera,
    handBackCamera,
  } = useMapCamera({
    detailMap,
    isActive,
    savedOnly,
    mapRef,
    snap,
    sheetView,
    sheetElRef,
    desktopPanelHiddenRef,
    selectedRestaurant,
    initialRestaurantId: initialRestaurant?._id,
  });

  const manual = useRef<typeof detailMap.overviewCamera.current>(null);
  const followPosition = useCallback(() => {
    manual.current = null;
    listFollowsMapRef.current = false;
    setListCenter(null);
    setAreaPending(false);
  }, []);
  const { locate: handleLocateMe, userInteractedRef, stopFollowing } = useMapLocationFollow({
    isActive,
    detailId: selectedRestaurant?._id ?? selectedMustEat?._id ?? null,
    geolocation,
    onLocate: followPosition,
    mapRef: detailMap.navigationRef,
    camera: { flyToSpot, getFlyPadding, getFlyPaddingRef },
  });

  const { magazineReturn, preserveCamera, resumeTop } = useMapResume({
    active: isActive, list: sheetView === 'list', filters, restaurants, port: contentRef, departureTop,
    manual, run: detailMap.run, overview: detailMap.overviewCamera, interacted: userInteractedRef, follows: listFollowsMapRef,
    area: areaIds, visible: listCenter?.visible, setArea: setAreaIds, setCenter: setListCenter,
  });
  const previousFilters = useRef(filterKey);
  useEffect(() => {
    if (previousFilters.current !== filterKey && !areaIds && !preserveCamera) {
      manual.current = null;
      setAreaPending(false);
    }
    previousFilters.current = filterKey;
  }, [filterKey, areaIds, preserveCamera]);

  /* Note where the detail came from (the tapped row, or the map and its camera,
     and the desktop panel state), so closing hands back exactly that. Read
     before the list unmounts. */
  const rememberListOrigin = useCallback(
    (origin: DetailOrigin, rowId: string | null) => {
      panelHiddenBeforeDetailRef.current = desktopPanelHidden;
      rememberCamera(origin !== 'list');
      rememberListReturn(origin, rowId);
    },
    [desktopPanelHidden, rememberCamera, rememberListReturn]
  );

  const handleRestaurantClick = useCallback(
    (r: MapRestaurant, origin: DetailOrigin = 'list') => {
      if (mapTapOnlyDismisses(origin)) {
        collapseSheetToPeek();
        return false;
      }
      userInteractedRef.current = true;
      if (sheetView === 'list' || origin === 'search') {
        rememberListOrigin(origin, origin === 'list' ? r._id : null);
      }
      if (sheetView === 'list') {
        const sheet = sheetElRef.current;
        detailOpenTopRef.current =
          sheet && isPhoneViewport()
            ? Math.max(mapStripLine(), sheet.getBoundingClientRect().top)
            : null;
      }
      setDesktopPanelHidden(false);
      trackEvent('restaurant_opened', {
        restaurant_id: r._id,
        restaurant_slug: r.slug,
        origin,
      });
      prepareSpotDetail(r);
      const isMobile = isSheetViewport();
      const isPhone = isPhoneViewport();
      setSearchOpen(false);
      setSelectedRestaurant(r);
      setSelectedMustEat(null);
      /* Set the detail padding before render so MapLibre never eases into it. */
      if (isPhone) mapRef.current?.jumpTo({ padding: phoneDetailFlyPadding() });
      setSheetView('detail');
      // A pin tap opens at the middle stage so the map stays in view;
      // everything else opens fully.
      const openAtPeek = isMobile && origin === 'map';
      const target = openAtPeek ? 'peek' : 'full';
      pendingDetailSnapRef.current = target;
      setSnap(target);
      /* Phones fly in the layout effect, once the canvas has its compact
         height. */
      if (!isPhone) {
        flyToSpot(r, {
          duration: 500,
          padding: openAtPeek
            ? pinTapFlyPadding()
            : getFlyPadding(isMobile ? 'full' : undefined),
        });
      }
      return true;
    },
    [mapTapOnlyDismisses, userInteractedRef, sheetView, setDesktopPanelHidden, setSelectedRestaurant, setSelectedMustEat, phoneDetailFlyPadding, setSheetView, setSnap, collapseSheetToPeek, rememberListOrigin, sheetElRef, flyToSpot, pinTapFlyPadding, getFlyPadding]
  );

  const pageDirRef = useRef<'prev' | 'next'>('next');

  const handlePageMustEat = useCallback(
    (dir: 'prev' | 'next') => {
      const target = dir === 'prev' ? mustEatPagerAdjacent.prev : mustEatPagerAdjacent.next;
      if (!target) return;
      pageDirRef.current = dir;
      userInteractedRef.current = true;
      trackEvent('must_eat_opened', {
        must_eat_id: target._id,
        restaurant_id: target.restaurant._id,
        origin: 'pager',
        direction: dir,
        unlocked: unlockedIds.has(target._id),
      });
      setSelectedMustEat(target);
      flyToSpot(target.restaurant, { duration: 400, padding: detailFlyPadding() });
      const sc = document.querySelector('[data-detail-scroll]');
      if (sc) (sc as HTMLElement).scrollTop = 0;
    },
    [mustEatPagerAdjacent.prev, mustEatPagerAdjacent.next, userInteractedRef, unlockedIds, setSelectedMustEat, flyToSpot, detailFlyPadding]
  );

  /* Lädt die Kachel des nächsten Spots in Blätterrichtung vor
     (lib/map/tilePreload.ts), erst wenn die Karte ruht, um laufende Kacheln
     nicht zu bremsen. */
  useEffect(() => {
    const ahead = <T,>(adj: { prev: T | null; next: T | null }) =>
      pageDirRef.current === 'prev' ? adj.prev : adj.next;
    const spot = selectedMustEat ? (ahead(mustEatPagerAdjacent)?.restaurant ?? null) : null;
    if (!spot) return;
    let unwatch = () => {};
    const cancelPoll = pollUntilMapReady({
      mapRef,
      onReady: (ref) => {
        const map = ref.getMap();
        const run = () => preloadSpotTiles(basemapTileTemplate(map), spot);
        if (map.loaded() && !map.isMoving()) return run();
        map.once('idle', run);
        unwatch = () => map.off('idle', run);
      },
    });
    return () => {
      cancelPoll();
      unwatch();
    };
  }, [selectedMustEat, mustEatPagerAdjacent]);

  const handleMustEatClick = useCallback(
    (m: MapMustEat) => {
      userInteractedRef.current = true;
      setDesktopPanelHidden(false);
      trackEvent('must_eat_opened', {
        must_eat_id: m._id,
        restaurant_id: m.restaurant._id,
        origin: selectedRestaurant ? 'restaurant_detail' : 'map',
        unlocked: unlockedIds.has(m._id),
      });
      const isMobile = isSheetViewport();
      if (sheetView === 'list') rememberListOrigin('list', m.restaurant._id);
      setSearchOpen(false);
      if (selectedRestaurant) setSelectedRestaurant(null);
      setSelectedMustEat(m);
      setSheetView('detail');
      pendingDetailSnapRef.current = 'full';
      if (isMobile) setSnap('full');
      flyToSpot(m.restaurant, { duration: 500, padding: detailFlyPadding() });
    },
    [userInteractedRef, setDesktopPanelHidden, selectedRestaurant, unlockedIds, sheetView, rememberListOrigin, setSelectedRestaurant, setSelectedMustEat, setSheetView, setSnap, flyToSpot, detailFlyPadding]
  );

  // Aim the camera and the list at the same departure spot, including after
  // switching restaurants or opening a Must Eat within the detail.
  const restoreListSpot = useCallback((fallback: MapMustEat['restaurant'] | null) => {
    const id = returnToRow(fallback?._id ?? null);
    return id && id !== fallback?._id ? restaurants.find(r => r._id === id) ?? fallback : fallback;
  }, [restaurants, returnToRow]);

  const handleRestaurantClose = useCallback(() => {
    if (window.history.state?.eatThisParent && new URLSearchParams(window.location.search).has('r')) {
      window.history.back();
      return;
    }
    if (magazineReturn) {
      setSelectedRestaurant(null);
      setSheetView('list');
      setSnap('mid');
      return;
    }
    const r = restoreListSpot(selectedRestaurant);
    setSelectedRestaurant(null);
    setSheetView('list');
    if (getDetailOrigin() !== 'list') {
      // Pins and suggestions return to the camera from before the first pick.
      const isPhone = isPhoneViewport();
      const nextSnap: typeof snap = isPhone ? 'mid' : 'peek';
      if (nextSnap !== snap) setSnap(nextSnap);
      if (!isPhone) reapplySnap(nextSnap);
      setDesktopPanelHidden(panelHiddenBeforeDetailRef.current);
      handBackCamera(selectedRestaurant, nextSnap, isPhone);
      return;
    }
    // A detail pushed down to peek returns the list at 'mid' so it is readable.
    // Phones always reset to 'mid': a stale 'full' would keep the full-snap UI
    // state over the window-scrolled list.
    const nextSnap: typeof snap = isPhoneViewport() ? 'mid' : snap === 'peek' ? 'mid' : snap;
    if (nextSnap !== snap) setSnap(nextSnap);
    if (r) {
      flyToSpot(r, {
        duration: 350,
        padding: getFlyPadding(nextSnap),
        eventData: ROW_RETURN_FLIGHT,
      });
    }
  }, [magazineReturn, selectedRestaurant, setSelectedRestaurant, restoreListSpot, setSheetView, getDetailOrigin, snap, setSnap, reapplySnap, setDesktopPanelHidden, handBackCamera, flyToSpot, getFlyPadding]);

  const handleMustEatClose = useCallback(() => {
    const m = selectedMustEat;
    setSelectedMustEat(null);
    if (selectedRestaurant) {
      flyToSpot(selectedRestaurant, { duration: 400, padding: getFlyPadding() });
      return;
    }
    const r = restoreListSpot(m?.restaurant ?? null);
    setSheetView('list');
    const nextSnap: typeof snap = isPhoneViewport() ? 'mid' : snap === 'peek' ? 'mid' : snap;
    if (nextSnap !== snap) setSnap(nextSnap);
    if (getDetailOrigin() !== 'list') {
      setDesktopPanelHidden(panelHiddenBeforeDetailRef.current);
      handBackCamera(null, nextSnap, isPhoneViewport());
    } else if (r) {
      flyToSpot(r, {
        duration: 350,
        padding: getFlyPadding(nextSnap),
        eventData: ROW_RETURN_FLIGHT,
      });
    }
  }, [selectedMustEat, setSelectedMustEat, selectedRestaurant, restoreListSpot, setSheetView, snap, setSnap, flyToSpot, getFlyPadding, getDetailOrigin, handBackCamera, setDesktopPanelHidden]);

  useEffect(() => {
    dismissDetailRef.current = () => {
      if (selectedMustEat) handleMustEatClose();
      else handleRestaurantClose();
    };
  }, [selectedMustEat, handleMustEatClose, handleRestaurantClose]);

  detailOpenersRef.current = {
    restaurant: (r) => handleRestaurantClick(r),
    mustEat: handleMustEatClick,
  };

  /* Re-anchor the list where the map now looks: always after a user gesture,
     after a flight only once the list follows. MapLibre ends flights with float
     noise, so the same centre twice is not a change. */
  const handleMapMoveEnd = useCallback((e: MapMove) => {
    const userGesture = e.originalEvent != null;
    if (userGesture) {
      userInteractedRef.current = true;
      stopFollowing();
    }
    // A pan between pins must not reorder the list we are returning to.
    if (userGesture && sheetViewRef.current === 'detail') return;
    const follows = listFollowsMove({
      userGesture,
      following: listFollowsMapRef.current,
      detailOpen: sheetViewRef.current === 'detail',
      rowReturn: isRowReturnFlight(e),
    });
    if (!follows) return;
    listFollowsMapRef.current = true;
    const surface = e.overview ?? mapRef.current;
    const panel = desktopPanelHiddenRef.current ? undefined : sheetElRef.current?.getBoundingClientRect();
    if (userGesture && sheetViewRef.current === 'list' && surface) {
      lastSurface.current = surface;
      const map = mapRef.current;
      manual.current = e.overview ? detailMap.overviewCamera.current : map && {
        latitude: e.viewState.latitude, longitude: e.viewState.longitude,
        zoom: map.getZoom(), padding: map.getPadding(), viewportHeight: map.getContainer().clientHeight,
      };
      setAreaPending(true);
    }
    const next = {
      lat: e.viewState.latitude,
      lng: e.viewState.longitude,
      visible: surface ? visibleSpotIds(surface, restaurants, panel) : undefined,
    };
    setListCenter((prev) => (sameCenter(prev, next) ? prev : next));
  }, [stopFollowing, userInteractedRef, restaurants, sheetElRef, desktopPanelHiddenRef, detailMap.overviewCamera]);

  function searchArea() {
    // The panel may have moved since the last gesture.
    const surface = lastSurface.current;
    const active = surface?.getContainer()?.isConnected ? surface : mapRef.current;
    if (!active) return;
    const panel = desktopPanelHiddenRef.current ? undefined : sheetElRef.current?.getBoundingClientRect();
    setChosenRadius(null);
    setAreaIds(visibleSpotIds(active, restaurants, panel));
    setAreaPending(false);
    if (contentRef.current) contentRef.current.scrollTop = 0;
    setDesktopPanelHidden(false);
  }

  const handleMapClick = useCallback(() => {
    const isMobile = isSheetViewport();
    if (!isMobile) return;
    collapseSheetToPeek();
  }, [collapseSheetToPeek]);

  // The draft only moves the visible panel. Commit the new scroll
  // position once the submitted results have rendered.
  const pendingSearchReveal = useRef(false);
  useLayoutEffect(() => {
    if (sheetView !== 'list') return;
    const sheet = sheetElRef.current;
    if (search && sheet?.dataset.openingScroll) {
      const top = Number(sheet.dataset.openingScroll);
      delete sheet.dataset.openingScroll;
      if (!window.scrollY) window.scrollTo({ top, behavior: 'instant' });
    }
    if (!pendingSearchReveal.current) return;
    pendingSearchReveal.current = false;
    dropLowered();
    revealPhoneSearch(sheet);
  }, [search, searchOpen, sheetView, sheetElRef]);

  const handleSearchChange = useCallback(
    (v: string) => {
      pendingSearchReveal.current = Boolean(v.trim()) && isPhoneViewport();
      setSearch(v);
      if (v.trim()) setDesktopPanelHidden(false);
      /* Tippen im Detail holt die Liste zurück, sonst läge das Ergebnis
         unsichtbar darunter. Leeren lässt die Ansicht in Ruhe. */
      if (!v.trim() || sheetView === 'list') return;
      detailClosedBySearchRef.current = true;
      setSelectedMustEat(null);
      setSelectedRestaurant(null);
      setSheetView('list');
      const nextSnap: typeof snap = isPhoneViewport() ? 'mid' : snap === 'peek' ? 'mid' : snap;
      if (nextSnap !== snap) setSnap(nextSnap);
    },
    [
      setDesktopPanelHidden,
      setSearch,
      sheetView,
      setSheetView,
      snap,
      setSnap,
      detailClosedBySearchRef,
      setSelectedMustEat,
      setSelectedRestaurant,
    ]
  );

  const handleSearchOpen = useCallback(() => {
    setSearchOpen(true);
  }, []);

  /* A picked filter brings the list up to 'mid', so the result set is in view. */
  const revealListForFilter = useCallback(() => {
    if (sheetView !== 'list') return;
    if (isPhoneViewport()) {
      const el = sheetElRef.current;
      if (
        el &&
        window.innerHeight - el.getBoundingClientRect().top < phoneListMidVisiblePx(window.innerHeight)
      ) {
        scrollListToAnchor('mid');
      }
      return;
    }
    if (snapRef.current === 'peek') setSnap('mid');
  }, [sheetView, setSnap, sheetElRef, scrollListToAnchor]);

  const handleBezirkChange = useCallback(
    (name: string | null) => {
      userInteractedRef.current = true;
      setBezirk(name);
      // A district needs visible map space even when chosen deep in the list.
      if (name && isPhoneViewport()) {
        dropLowered();
        scrollListToAnchor('mid', 'instant');
      } else if (name && isSheetViewport()) setSnap('mid');
      else revealListForFilter();
    },
    [userInteractedRef, setBezirk, revealListForFilter, scrollListToAnchor, setSnap]
  );
  const handleCategoryChange = useCallback(
    (c: MapCategory) => {
      userInteractedRef.current = true;
      setCategory(c);
      if (c !== 'All') revealListForFilter();
    },
    [userInteractedRef, setCategory, revealListForFilter]
  );
  const handlePriceChange = useCallback(
    (id: string | null) => {
      userInteractedRef.current = true;
      setPrice(id);
      if (id !== null) revealListForFilter();
    },
    [userInteractedRef, setPrice, revealListForFilter]
  );
  const handleOpenOnlyChange = useCallback(
    (v: MapFilterState['openOnly']) => {
      userInteractedRef.current = true;
      setOpenOnly(v);
      if (v) revealListForFilter();
    },
    [userInteractedRef, setOpenOnly, revealListForFilter]
  );

  function selectRadius(next: MapRadius | null) {
    userInteractedRef.current = true;
    setAreaPending(false);
    setChosenRadius(next);
    if (!next) return;
    setAreaIds(null);
    manual.current = null;
    listFollowsMapRef.current = false;
    setListCenter(null);
    revealListForFilter();
  }

  const handleUnlock = useCallback(async () => {
    if (!selectedMustEat) return false;
    const full = await reveal(selectedMustEat._id);
    if (!full) return false;
    setSelectedMustEat(full);
    return true;
  }, [selectedMustEat, setSelectedMustEat, reveal]);

  const district = useDistrictArea(bezirk);
  const circle = useMemo(() => radius && location ? radiusArea(location, radius) : null, [radius, location]);
  const { fitCameraToSpots, getInitialCamera } = useMapCameraRefit({
    district: radius ? null : district,
    narrowedDistrict: category !== 'All' || !!price || !!openOnly || savedOnly || !!search.trim(),
    radiusPoints: circle?.points,
    run: detailMap.run,
    navigationRef: detailMap.navigationRef,
    manual,
    refitOnResize: isActive && !searchOpen && (!!radius || !isDefaultFilterState(filters)),
    savedOnly,
    getFlyPaddingRef,
    initialCamera,
    displayedRestaurants,
    filterKey: `${radius ?? ''}|${category}|${bezirk ?? ''}|${price ?? ''}|${openOnly}|${savedOnly ? catalogue.map((r) => r._id).join(',') : 'all'}`,
    search,
    searchTermsLoaded,
    detailOpen: Boolean(selectedRestaurant || selectedMustEat || areaIds || (preserveCamera && !radius)),
  });

  useMapWindowScrollKeeper(isActive);

  useMapDeepLinks({
    mapRef,
    restaurants,
    mustEats,
    isActive,
    userInteractedRef,
    onRestaurantSlugMatch: handleRestaurantClick,
    onMustEatIdMatch: handleMustEatClick,
    onRestaurantCameraReady: (target) => {
      if (selectedRestaurant?._id !== target._id || sheetView !== 'detail') return;
      flyToSpot(target, { duration: 500, padding: detailFlyPadding() });
    },
    onMustEatCameraReady: (target) => {
      if (selectedMustEat?._id !== target._id || sheetView !== 'detail') return;
      flyToSpot(target.restaurant, { duration: 500, padding: detailFlyPadding() });
    },
    initialRestaurant,
    fitCameraToSpots,
  });

  useMapFilterUrl({
    isActive,
    restaurants,
    category,
    bezirk,
    price,
    search,
    openOnly,
    savedOnly,
    setSavedOnly,
    setCategory,
    setBezirk,
    setPrice,
    setSearch,
    setOpenOnly,
    sheetView,
    setSnap,
  });

  return (
    <MapSectionBody
      isActive={isActive}
      mapRef={mapRef}
      detailMap={detailMap}
      handleRef={handleRef}
      setHeaderRef={setHeaderRef}
      setContentRef={setContentRef}
      setSheetRef={setSheetRef}
      sheetView={sheetView}
      snap={snap}
      dragging={dragging}
      displayedRestaurants={displayedRestaurants}
      getInitialCamera={getInitialCamera}
      outsideArea={outsideArea}
      listRestaurants={listRestaurants}
      initialBerlinTime={orderedAt}
      related={{ catalogue: restaurants, open: openRelated, parent: relatedParent,
        candidates: optionCounts.timeCandidates, openAt, plannedTime: typeof openOnly === 'string' ? openOnly : undefined }}
      restaurantMustEats={restaurantMustEats}
      selectedRestaurant={selectedRestaurant}
      listFocusId={listFocusId}
      detailOrigin={sheetView === 'detail' ? getDetailOrigin() : 'list'}
      selectedMustEat={selectedMustEat ? mustEats.find(card => card._id === selectedMustEat._id) ?? null : null}
      primaryMustEats={primaryMustEats}
      searchCards={earlySearch ? mustEats : undefined}
      unlockedIds={unlockedIds}
      revealedMustEatIds={revealedMustEatIds}
      favoriteIds={favoriteIds}
      location={location}
      locationError={locationError}
      uid={uid}
      cardViewerKey={cardViewerKey}
      userTier={userTier}
      mapDataLoading={mapDataLoading || (savedOnly && favoritesLoading)}
      mapDataError={mapDataError}
      mapDataHasContent={restaurants.length > 0 || mustEats.length > 0}
      categories={categories}
      category={category}
      setCategory={handleCategoryChange}
      search={search}
      district={district}
      circle={circle}
      bezirk={bezirk}
      bezirkNames={bezirkNames}
      price={price}
      setPrice={handlePriceChange}
      priceBucketIds={priceBucketIds}
      optionCounts={optionCounts}
      savedOnly={savedOnly}
      setSavedOnly={setSavedOnly}
      openOnly={openOnly}
      setOpenOnly={handleOpenOnlyChange}
      searchOpen={searchOpen}
      setSearchOpen={setSearchOpen}
      onSearchOpen={handleSearchOpen}
      resumeTop={resumeTop}
      nearby={canUseRadius && radiusCounts ? { radius, counts: radiusCounts, select: selectRadius } : undefined}
      areaIds={areaIds}
      onSearchArea={areaPending ? searchArea : undefined}
      onClearArea={areaIds ? () => { setAreaIds(null); setAreaPending(false); } : undefined}
      onMapClick={handleMapClick}
      onMapMoveEnd={handleMapMoveEnd}
      onRestaurantClick={handleRestaurantClick}
      onMustEatClick={handleMustEatClick}
      onLocateMe={handleLocateMe}
      locateLoading={locating}
      onRestaurantClose={handleRestaurantClose}
      cardParent={cardParent}
      onMustEatClose={closeCard}
      mustEatPagerPrev={mustEatPagerAdjacent.prev}
      mustEatPagerNext={mustEatPagerAdjacent.next}
      mustEatPagerPosition={mustEatPagerPosition}
      mustEatCollection={mustEatCollection}
      onPageMustEat={handlePageMustEat}
      onViewRestaurantFromMustEat={viewCardRestaurant}
      onUnlock={handleUnlock}
      onSearchChange={handleSearchChange}
      suggestSpots={suggest}
      suggestTerms={suggestTerms}
      alternatives={alternatives}
      onBezirkChange={handleBezirkChange}
      onToggleFavorite={toggleFavorite}
      desktopPanelHidden={desktopPanelHidden}
      onToggleDesktopPanel={() => setDesktopPanelHidden(!desktopPanelHiddenRef.current)}
      onRetryMapData={refetchMapData}
      myLocationAriaLabel={t('map.myLocationAriaLabel') ?? 'My location'}
      restaurantsListAriaLabel={t('map.restaurantsListAriaLabel') ?? 'Restaurants nearby'}
    />
  );
}

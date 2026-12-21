'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import MapSheetDetail from './RetryableMapSheetDetail';
import type { Ref, RefObject } from 'react';
import type { Theme } from '@/lib/theme';
import type { DetailMap, MapMove } from '@/lib/map/useDetailMap';
import type { MapRef } from 'react-map-gl/maplibre';
import type { MapRestaurant, MapMustEat, MapCategory } from '@/lib/types';
import type { CategoryDef } from '@/lib/categories';
import type { SheetView, SheetSnap, UserLocation, UserTier, MapOptionCounts } from '@/lib/map';
import type { DetailOrigin } from '@/lib/map/phoneSheetSnaps';
import type { InitialMustEatsData } from '@/lib/map/initial-surface-data';
import type { UserLocationError } from '@/lib/map/useUserLocation';
import { useMapLocationFeedback } from '@/lib/map/useMapLocationFeedback';

import { useMapStylesheetRetry } from './useMapStylesheetRetry';
import MapCanvasLayer from './LazyMapCanvasLayer';
import RestaurantList from './RestaurantList';
import { INITIAL_LIST_ROWS, LIST_ROWS_PER_BATCH } from '@/lib/map/listWindow';
import MapListHeader from './MapListHeader';
import MapIntro from './MapIntro';
import MapDataNotice from './MapDataNotice';
import MapSearchToolbar, { type MapSearchState } from './MapSearchToolbar';
import type { InitialCamera } from '@/lib/map/useMapCamera';
import styles from './MapLayout.module.css';
import controlStyles from './MapControls.module.css';
import sheetStyles from './MapSheet.module.css';

interface MapBodyRefs {
  mapRef: RefObject<MapRef | null>;
  detailMap: DetailMap;
  handleRef: Ref<HTMLButtonElement | null>;
  setHeaderRef: (el: HTMLDivElement | null) => void;
  setContentRef: (el: HTMLDivElement | null) => void;
  setSheetRef: (el: HTMLDivElement | null) => void;
}

/* What the body renders: pure UI flags (sheet view, snap, drag) plus the
   data lists / selections / user context that drive markers and the sheet. */
interface MapBodyState {
  initialTheme?: Theme;
  isActive: boolean;
  sheetView: SheetView;
  snap: SheetSnap;
  dragging: boolean;
  desktopPanelHidden: boolean;
  displayedRestaurants: MapRestaurant[];
  /** Die Kamera, auf der die Karte aufgeht (useMapCamera.initialCamera). */
  getInitialCamera: () => InitialCamera | null;
  /** Was die Liste zeigt: dieselben Treffer, nach Nähe statt nach Karte. */
  listRestaurants: MapRestaurant[];
  restaurantMustEats: MapMustEat[];
  selectedRestaurant: MapRestaurant | null;
  /** Row the list points at once no detail is open — the spot that was just
   *  closed. Keeps that row rendered past the windowed budget and marks it, so
   *  closing a spot lands you next to it instead of somewhere in the list. */
  listFocusId: string | null;
  /** Where the open detail came from — its close button says where it goes. */
  detailOrigin: DetailOrigin;
  selectedMustEat: MapMustEat | null;
  primaryMustEats: Map<string, MapMustEat>;
  searchCards?: MapMustEat[];
  unlockedIds: Set<string>;
  /** Must-eat IDs pre-revealed for anon visitors. Empty for signed-in users. */
  revealedMustEatIds: Set<string>;
  favoriteIds: Set<string>;
  location: UserLocation | null;
  locationError: UserLocationError | null;
  uid: string | null;
  cardViewerKey: string;
  userTier: UserTier;
  mapDataLoading: boolean;
  mapDataError: string | null;
  mapDataHasContent: boolean;
}

/* Filter values + their setters / change handlers. Bundled together because
   each value travels with its setter in the same render. */
interface MapBodyFilterState extends MapSearchState {
  district?: import('@/lib/map/districtArea').DistrictArea | null;
  savedOnly: boolean;
  setSavedOnly: (v: boolean) => void;
  categories: CategoryDef[];
  category: MapCategory;
  setCategory: (c: MapCategory) => void;
  bezirk: string | null;
  bezirkNames: string[];
  onBezirkChange: (name: string | null) => void;
  price: string | null;
  setPrice: (id: string | null) => void;
  priceBucketIds: string[];
  optionCounts: MapOptionCounts;
  openOnly: boolean;
  setOpenOnly: (v: boolean) => void;
}

/* Map / sheet event handlers (everything not filter-related). */
interface MapBodyHandlers {
  onMapClick: () => void;
  onMapMoveEnd: (e: MapMove) => void;
  /* Meldet zurueck, OB der Spot aufgegangen ist. Bei offener Sheet raeumt der
     erste Tipp auf die Karte nur weg und waehlt nichts aus (siehe
     mapTapOnlyDismisses in MapSection) — der gesperrte Pin darf dann auch
     keinen Oeffnungs-Treffer melden. */
  onRestaurantClick: (r: MapRestaurant, origin?: DetailOrigin) => boolean | void;
  onMustEatClick: (m: MapMustEat) => void;
  onLocateMe: () => void;
  locateLoading: boolean;
  onRestaurantClose: () => void;
  onMustEatClose: () => void;
  mustEatPagerPrev: MapMustEat | null;
  mustEatPagerNext: MapMustEat | null;
  mustEatPagerPosition?: { index: number; count: number };
  mustEatCollection?: { count: number; total: number };
  onPageMustEat: (dir: 'prev' | 'next') => void;
  onViewRestaurantFromMustEat: () => void;
  onUnlock: () => Promise<boolean>;
  onToggleFavorite: () => void;
  onToggleDesktopPanel: () => void;
  onRetryMapData: () => void;
}

/* Host-locale-aware aria copy passed in from the server-rendered shell. */
interface MapBodyAria {
  myLocationAriaLabel: string;
  restaurantsListAriaLabel: string;
}

type MapSectionBodyProps = MapBodyRefs &
  MapBodyState &
  MapBodyFilterState &
  MapBodyHandlers &
  MapBodyAria;

export default function MapSectionBody(props: MapSectionBodyProps) {
  const locale = useLocale();
  const {
    isActive,
    mapRef,
    handleRef,
    setHeaderRef,
    setContentRef,
    setSheetRef,
    sheetView,
    listFocusId,
    detailOrigin,
    snap,
    dragging,
    displayedRestaurants,
    getInitialCamera,
    detailMap,
    listRestaurants,
    restaurantMustEats,
    selectedRestaurant,
    selectedMustEat,
    primaryMustEats,
    unlockedIds,
    revealedMustEatIds,
    favoriteIds,
    location,
    locationError,
    uid,
    cardViewerKey,
    userTier,
    mapDataLoading,
    mapDataError,
    mapDataHasContent,
    categories,
    savedOnly,
    setSavedOnly,
    category,
    setCategory,
    search,
    bezirk,
    bezirkNames,
    price,
    setPrice,
    priceBucketIds,
    optionCounts,
    openOnly,
    setOpenOnly,
    searchOpen,
    setSearchOpen,
    onSearchOpen,
    onMapClick,
    onMapMoveEnd,
    onRestaurantClick,
    onMustEatClick,
    onLocateMe,
    locateLoading,
    onRestaurantClose,
    onMustEatClose,
    mustEatPagerPrev,
    mustEatPagerNext,
    mustEatPagerPosition,
    mustEatCollection,
    onPageMustEat,
    onViewRestaurantFromMustEat,
    onUnlock,
    onSearchChange,
    suggestSpots,
    suggestTerms,
    onBezirkChange,
    onToggleFavorite,
    desktopPanelHidden,
    onToggleDesktopPanel,
    onRetryMapData,
    myLocationAriaLabel,
    restaurantsListAriaLabel,
  } = props;

  /* Die Must-Eats-Erklärung im Detail gibt es nur für Gäste; ihre Demo-Karte
     ist eine der offenen aus dem Stapel (MustEatsOnboarding). */
  const onboardingData = useMemo<InitialMustEatsData | undefined>(
    () =>
      uid
        ? undefined
        : {
            mustEats: [...primaryMustEats.values()],
            revealedMustEatIds: [...revealedMustEatIds],
          },
    [uid, primaryMustEats, revealedMustEatIds]
  );

  /* Every input that reorders or re-scopes the list, in one string. */
  const listFilterKey = `${category}|${bezirk ?? ''}|${price ?? ''}|${openOnly}|${savedOnly}|${search.trim()}`;

  /* Wie viele Listenzeilen gerendert werden. Der Stand liegt hier und nicht in
     RestaurantList, weil ein Sprung ins Detail die Liste aushängt: beim
     Zurück wird die alte Scroll-Position wiederhergestellt, und
     eine in der Liste gehaltene Zahl wäre dann wieder bei INITIAL_LIST_ROWS —
     die Seite wäre kürzer als die Position, auf die zurückgesprungen wird.
     Ein neuer Filter ist dagegen eine neue Liste und fängt oben an. */
  const [listRows, setListRows] = useState(INITIAL_LIST_ROWS);
  /* Keyed on the filter, not on the list array: that array is also rebuilt when
     a position fix re-sorts it or the catalogue refetches after sign-in, both
     with a detail open, and a reset then would make the list shorter than the
     position it returns to. */
  useEffect(() => {
    setListRows(INITIAL_LIST_ROWS);
  }, [listFilterKey]);
  const showMoreRows = useCallback(() => setListRows((n) => n + LIST_ROWS_PER_BATCH), []);

  const handleResetFilters = () => {
    setSavedOnly(false);
    setCategory('All');
    onBezirkChange(null);
    setPrice(null);
    setOpenOnly(false);
  };
  const handleClearSearch = () => {
    onSearchChange('');
    setSearchOpen(false);
  };
  const handleMapRestaurantClick = useCallback(
    (r: MapRestaurant) => onRestaurantClick(r, 'map'),
    [onRestaurantClick]
  );
  /* Esc schließt das Spot-Detail wie sein Zurück-Knopf. Offene Ebenen darüber
     (Galerie, Zoom, Menü, Login) haben eigene Esc-Handler und gehen vor. */
  const restaurantDetailOpen = sheetView === 'detail' && !selectedMustEat && !!selectedRestaurant;
  useEffect(() => {
    if (!restaurantDetailOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      /* Das Menü liegt verborgen immer im DOM — nur sichtbare Ebenen zählen. */
      const layerOpen = [...document.querySelectorAll('[aria-modal="true"]')].some(
        (el) => el.getClientRects().length > 0
      );
      if (layerOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      onRestaurantClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [restaurantDetailOpen, onRestaurantClose]);
  const handleLocateMe = useMapLocationFeedback({
    locale, isActive, sheetView, searchOpen, location, locationError, locateLoading,
    mapDataLoading, mapDataError, onLocateMe,
  });

  const [detailRetry, setDetailRetry] = useState(0);
  const { unavailable: stylesUnavailable, retry: retryStyles } = useMapStylesheetRetry(isActive);
  const retryDetails = useCallback(() => {
    retryStyles();
    setDetailRetry(n => n + 1);
  }, [retryStyles]);

  const renderLocateControl = () => (
    <button
      type="button"
      onClick={handleLocateMe}
      disabled={locateLoading}
      /* In the invite state the accessible name IS the visible label —
               anything else leaves a screen reader hearing one control and
               everyone else reading another. */
      aria-label={myLocationAriaLabel}
      className={controlStyles.fab}
      data-locate-fab=""
    >
      <svg
        className={controlStyles.fabIcon}
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="6.5" />
        <circle cx="12" cy="12" r="2" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      </svg>
    </button>
  );

  const sheetHandle = (
    <button ref={handleRef} type="button" className={sheetStyles.handle} data-sheet-handle=""
      aria-label={locale === 'en' ? 'Expand or collapse panel' : 'Ansicht auf- oder zuklappen'} />
  );

  return (
    <main
      className={`app-page${isActive ? ' active' : ''}`}
      data-page="map"
      data-map-view={sheetView}
      data-map-snap={snap}
    >
      {/* Die H1 der Seite steht in MapIntro, über der Karte. Die Detail-Panels
          tragen h2, und die einzige H1 gehört der Kartenseite selbst. */}
      <div className={styles.shell} data-map-shell="" data-map-view={sheetView}>
        {/* The body data attributes slide the floating search toolbar + burger
            chip off-screen at full/detail states (see MapControls.module.css). */}
        <div
          className={styles.body}
          data-map-body=""
          data-map-view={sheetView}
          data-map-snap={snap}
          data-detail-kind={
            sheetView === 'detail'
              ? selectedMustEat
                ? 'must-eat'
                : selectedRestaurant
                  ? 'restaurant'
                  : undefined
              : undefined
          }
          data-panel-hidden={desktopPanelHidden ? 'true' : undefined}
          /* Die aufgeklappte Suchleiste liegt in derselben Zeile wie der
             Titel. Statt sie zu kürzen, bis sie irgendwo gerade so vorbeikommt,
             tritt der Titel zur Seite — siehe MapIntro.module.css. */
          data-search-open={searchOpen || search ? '' : undefined}

        >
          <MapSearchToolbar openingSpots={displayedRestaurants} detailOpen={sheetView === 'detail'} search={search} searchOpen={searchOpen} setSearchOpen={setSearchOpen}
            onSearchOpen={onSearchOpen} onSearchChange={onSearchChange} suggestTerms={suggestTerms}
            suggestSpots={suggestSpots} onRestaurantClick={onRestaurantClick} locale={locale}
            locateControl={renderLocateControl()} />

          {/* The map's frame. On the phone it lies OVER the sheet and ends
              where the sheet begins — at its top edge, and never above the
              strip line — so the real map covers the strip above the stuck
              bar and no row shows there, however fast the page flies
              (MapLayout.module.css, "The map frame"). Elsewhere it has no
              box. */}
          <div className={styles.mapFrame} data-map-frame="">
            <div className={styles.mapWrap} data-map-canvas="">
              {/* Die H1 der Seite: im HTML, aber visuell ausgeblendet (siehe
                  MapIntro). Steht in der Kartenhülle, damit sie im
                  Must-Eat-Takeover mit der Karte verschwindet. */}
              <MapIntro locale={locale} />
              <div className={styles.liveMapLayer} data-live-map-layer="" data-saved-only={savedOnly || undefined}>
                <MapCanvasLayer
                  stylesUnavailable={stylesUnavailable}
                  retryVersion={detailRetry} onRetry={retryDetails}
                  initialTheme={props.initialTheme}
                  mapRef={mapRef}
                  detailMap={detailMap}
                  locale={locale}
                  getInitialCamera={getInitialCamera}
                  onMapClick={onMapClick}
                  onMoveEnd={onMapMoveEnd}
                  district={props.district}
                  displayedRestaurants={displayedRestaurants}
                  selectedRestaurant={selectedRestaurant}
                  onRestaurantClick={handleMapRestaurantClick}
                  /* Der Spot, um den es gerade geht. Beim Must-Eat-Detail ist
                   `selectedRestaurant` null (siehe handleMustEatClick), das
                   Gericht gehört aber zu einem Spot — auf der Karte ist das
                   derselbe Punkt, also tritt auch dort der Rest zurück. */
                  focusedRestaurantId={
                    selectedRestaurant?._id ?? selectedMustEat?.restaurant._id ?? null
                  }
                  location={location}
                />
              </div>

              {/* No floating modals on desktop: both mobile and desktop render
                  the detail in the side panel / bottom sheet so the selected
                  marker stays visible on the map. */}
            </div>

            {/* Geometry anchor for the map credit during phone sheet gestures. */}
            <div className={controlStyles.locateDock} data-locate-dock="" aria-hidden="true" />
          </div>

          <button
            type="button"
            className={`et-btn et-btn-paper et-btn-map-control ${controlStyles.mapBurger}`}
            data-map-burger=""
            suppressHydrationWarning
            aria-controls="burgerDrawer"
            aria-expanded="false"
            aria-label={locale === 'en' ? 'Menu' : 'Menü'}
          >
            <span className={controlStyles.mapBurgerLines} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>{locale === 'en' ? 'Menu' : 'Menü'}</span>
          </button>

          {/* Desktop disclosure sits before its controlled panel in the DOM so
              the next Tab enters newly revealed panel content. */}
          <button
            type="button"
            className={controlStyles.panelToggle}
            aria-label={
              locale === 'en'
                ? desktopPanelHidden
                  ? 'Show results panel'
                  : 'Hide results panel'
                : desktopPanelHidden
                  ? 'Ergebnisliste einblenden'
                  : 'Ergebnisliste ausblenden'
            }
            aria-controls="map-results-panel"
            aria-expanded={!desktopPanelHidden}
            onClick={onToggleDesktopPanel}
          >
            {/* Einzige Richtungsmarke der Map: die Desktop-Panel-Lasche. */}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9 5 7 7-7 7" />
            </svg>
          </button>

          <aside
            id="map-results-panel"
            ref={setSheetRef}
            className={sheetStyles.list}
            data-map-sheet=""
            data-snap={snap}
            data-view={sheetView}
            data-dragging={dragging ? 'true' : undefined}
            /* Die aufgeklappte Suchleiste liegt in derselben Zeile wie der
             Titel. Statt sie zu kürzen, bis sie irgendwo gerade so vorbeikommt,
             tritt der Titel zur Seite — siehe MapIntro.module.css. */
            data-search-open={searchOpen || search ? '' : undefined}
            data-detail-kind={
              sheetView === 'detail'
                ? selectedMustEat
                  ? 'must-eat'
                  : selectedRestaurant
                    ? 'restaurant'
                    : undefined
                : undefined
            }
            aria-label={restaurantsListAriaLabel}
            aria-hidden={desktopPanelHidden || undefined}
            inert={desktopPanelHidden || undefined}
          >
            {/* In the list the handle rides in the sticky filter bar instead
                (see MapListHeader); in a restaurant detail it sticks itself
                (MapSheet.module.css). Either way it is the way back to the
                map, so it has to stay on screen. */}
            {sheetView === 'detail' && sheetHandle}

            {/* The restaurant detail's chrome (back pill, save) lives on the
                photo hero, not in the handle bar. */}

            {sheetView === 'detail' && selectedMustEat ? (
              <MapSheetDetail
                retryVersion={detailRetry} onRetry={retryDetails} locale={locale}
                kind="mustEat"
                viewerKey={cardViewerKey}
                contentRef={setContentRef}
                uid={uid}
                userTier={userTier}
                userLocation={location}
                locationError={locationError}
                onRequestLocation={onLocateMe}
                unlockedIds={unlockedIds}
                mustEat={selectedMustEat}
                onUnlock={onUnlock}
                onClose={onMustEatClose}
                onViewRestaurant={onViewRestaurantFromMustEat}
                prevMustEat={mustEatPagerPrev}
                nextMustEat={mustEatPagerNext}
                mustEatPosition={mustEatPagerPosition}
                mustEatCollection={mustEatCollection}
                onboardingData={onboardingData}
                onPagePrev={() => onPageMustEat('prev')}
                onPageNext={() => onPageMustEat('next')}
              />
            ) : sheetView === 'detail' && selectedRestaurant ? (
              <MapSheetDetail
                retryVersion={detailRetry} onRetry={retryDetails} locale={locale}
                kind="restaurant"
                viewerKey={cardViewerKey}
                contentRef={setContentRef}
                uid={uid}
                userTier={userTier}
                userLocation={location}
                unlockedIds={unlockedIds}
                restaurant={selectedRestaurant}
                mustEats={restaurantMustEats}
                revealedMustEatIds={revealedMustEatIds}
                onClose={onRestaurantClose}
                closeTarget={detailOrigin}
                onMustEatClick={onMustEatClick}
                isFavorite={favoriteIds.has(selectedRestaurant._id)}
                onToggleFavorite={onToggleFavorite}
              />
            ) : (
              <>
                {props.searchCards && <div data-first-detail="" suppressHydrationWarning
                  dangerouslySetInnerHTML={{ __html: '' }} />}
                <MapListHeader
                  clearSaved={savedOnly ? () => setSavedOnly(false) : undefined}
                  headerRef={setHeaderRef}
                  grabber={sheetHandle}
                  categories={categories}
                  category={category}
                  onCategoryChange={setCategory}
                  openOnly={openOnly}
                  onOpenOnly={setOpenOnly}
                  bezirkNames={bezirkNames}
                  bezirk={bezirk}
                  onBezirk={onBezirkChange}
                  priceBucketIds={priceBucketIds}
                  price={price}
                  onPrice={setPrice}
                  optionCounts={optionCounts}
                />
                <div ref={setContentRef} className={sheetStyles.listScroll} data-sheet-content="">
                  <RestaurantList
                    restaurants={listRestaurants}
                    userLocation={location}
                    selectedId={selectedRestaurant?._id ?? listFocusId}
                    onSelect={onRestaurantClick}
                    primaryMustEats={primaryMustEats}
                    searchCards={props.searchCards}
                    unlockedIds={unlockedIds}
                    revealedMustEatIds={revealedMustEatIds}
                    onResetFilters={handleResetFilters}
                    onClearSearch={handleClearSearch}
                    searchQuery={search}
                    filtersActive={category !== 'All' || Boolean(bezirk || price) || openOnly || savedOnly}
                    visibleRows={listRows}
                    onNeedMoreRows={showMoreRows}
                  />
                </div>
              </>
            )}
          </aside>

          <MapDataNotice
            error={mapDataError}
            hasData={mapDataHasContent}
            onRetry={onRetryMapData}
          />

          {/* Die Standort-Meldung selbst haengt in der zentralen Info-Karte
              (NotificationToast); hier steht der Automat, der sie fuettert. */}
        </div>
      </div>
    </main>
  );
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MapCategory, MapRestaurant } from '@/lib/types';
import {
  buildMapFilterIndex,
  currentUrl,
  hasActiveChips,
  isDefaultFilterState,
  resolveMapFilterState,
  urlWithParams,
  writeMapFilterParams,
  MAP_FILTER_DEFAULTS,
  type MapFilterState,
} from './mapFilterParams';

interface Args extends MapFilterState {
  isActive: boolean;
  /** Speist den Slug-Index, aus dem ?cat= und ?bezirk= aufgeloest werden. */
  restaurants: MapRestaurant[];
  setCategory: (c: MapCategory) => void;
  setBezirk: (name: string | null) => void;
  setPrice: (id: string | null) => void;
  setSearch: (v: string) => void;
  setOpenOnly: (v: MapFilterState['openOnly']) => void;
  setSavedOnly: (v: boolean) => void;
  /** The sheet is a peek by default; a URL that arrives pre-filtered should
   *  show the result it filtered for. Only ever raises the list view. */
  sheetView: 'list' | 'detail';
  setSnap: (snap: 'peek' | 'mid' | 'full') => void;
}

/**
 * Keeps the map filters in the query string, both directions.
 *
 * Inbound: `?cat=` and `?bezirk=` arrive from the kategorie, bezirk and guide
 * pages, so their names and slug values are fixed. Every filter is also written
 * when the user picks it, which makes a filtered map shareable, bookmarkable
 * and survivable across a reload.
 *
 * The push rule: the first time a chip filter goes active we push one history
 * entry and replace it until the original URL is restored. Back therefore
 * returns to the unfiltered map instead of leaving it, and ten chip changes
 * still cost exactly one back press. Typing in the search box only ever
 * replaces: a query is a keystroke stream, not a decision.
 */
export function useMapFilterUrl({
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
}: Args) {
  const index = useMemo(() => buildMapFilterIndex([restaurants]), [restaurants]);

  /* Applying a URL state is the same work at mount and on popstate, and both
     need the freshest setters — hence the ref rather than a dependency. */
  const applyRef = useRef<(locationSearch: string) => MapFilterState>(() => MAP_FILTER_DEFAULTS);
  applyRef.current = (locationSearch: string) => {
    const next = resolveMapFilterState(locationSearch, index);
    if (next.category !== category) setCategory(next.category);
    if (next.bezirk !== bezirk) setBezirk(next.bezirk);
    if (next.price !== price) setPrice(next.price);
    if (next.search !== search) setSearch(next.search);
    if (next.openOnly !== openOnly) setOpenOnly(next.openOnly);
    if (next.savedOnly !== savedOnly) setSavedOnly(next.savedOnly);
    return next;
  };

  /* The URL wins at mount, and the writer below stays out of the way until it
     has. This is state and not a ref on purpose: a ref would flip within the
     same commit, the writer would then run while the props still held the
     defaults, and its first act would be to strip the very ?cat= it was handed.
     As state it batches with the setters above, so the writer's first run
     already sees the URL's filters and finds nothing to change. */
  const [hydrated, setHydrated] = useState(false);
  // Apply the submitted query before paint, in the same commit that retires
  // the opening list. No unfiltered row should be exposed under a pending tap.
  useLayoutEffect(() => {
    if (hydrated || !isActive) return;
    const params = new URLSearchParams(window.location.search);
    // ?price= trägt eine feste Stufen-ID und braucht die Zeilen nicht.
    const needsIndex = params.has('cat') || params.has('bezirk');
    // Slug resolution needs the rows; q/open don't, so a URL carrying only
    // those applies immediately instead of waiting on a fetch.
    if (needsIndex && restaurants.length === 0) return;
    // The router can restore the server URL after a native search was
    // submitted. Adopt only the committed value, never the active draft.
    const input = document.querySelector<HTMLInputElement & { openingQuery?: string }>('input[name="map-search"]');
    if (input?.openingQuery && !params.has('q')) params.set('q', input.openingQuery);
    if (input) delete input.openingQuery;
    setHydrated(true);
    const applied = applyRef.current(params.toString());
    // Opening the saved map keeps the phone's larger map area for the named pins.
    if (sheetView === 'list' && !isDefaultFilterState({ ...applied, savedOnly: false })) {
      setSnap('mid');
    }
  }, [hydrated, isActive, restaurants, index, sheetView, setSnap]);

  useEffect(() => {
    if (!hydrated || !isActive) return;
    const state: MapFilterState = { category, bezirk, price, search, openOnly, savedOnly };
    const params = new URLSearchParams(window.location.search);
    writeMapFilterParams(params, state, index);
    const next = urlWithParams(params);
    if (next === currentUrl()) return;

    const history = window.history;
    const base = history.state?.eatThisFilterBase;
    if (hasActiveChips(state) && !base &&
        !hasActiveChips(resolveMapFilterState(window.location.search, index))) {
      history.pushState({ ...history.state, eatThisFilterBase: currentUrl() }, '', next);
      return;
    }
    // Only undo our own entry when its predecessor exactly matches the target.
    // A changed query, a detail link or an inbound filter stays in this entry.
    if (base === next && sheetView === 'list') {
      history.back();
      return;
    }
    history.replaceState(history.state, '', next);
  }, [hydrated, isActive, sheetView, category, bezirk, price, search, openOnly, savedOnly, index]);

  useEffect(() => {
    if (!isActive) return;
    const onPopState = () => applyRef.current(window.location.search);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isActive]);
}

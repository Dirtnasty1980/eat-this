'use client';
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, useId, type ReactNode } from 'react';
import { watchSearchFocus } from '@/lib/map/searchDraft';
import { CloseIcon, SearchGlassIcon } from './icons';
import type { MapRestaurant } from '@/lib/types';
import type { SearchCompletion } from '@/lib/map/searchCompletions';
import MapSearchSuggestions from './MapSearchSuggestions';
import type { SearchAlternatives } from '@/lib/map/spotSearch';
import type { FilterRecovery } from '@/lib/map/filterRecovery';
import { moveSuggestion, alternativeLabel } from '@/lib/map/searchPresentation';
import controlStyles from './MapControls.module.css';

/* How long iOS takes to bring the keyboard up or put it away — the window in
   which a scroll without a finger on the screen is the keyboard's, not the
   user's. */
const KEYBOARD_SETTLE_MS = 700;

export interface MapSearchState {
  /** The query the list is filtered by — set on submit, not per key. */
  search: string;
  onSearchChange: (v: string) => void;
  /** Spots to suggest for what is typed (useMapFilters). */
  alternatives: (query: string, except?: FilterRecovery['chip']) => SearchAlternatives<MapRestaurant> | undefined;
  suggestTerms: (query: string) => SearchCompletion[];
  suggestSpots: (query: string) => MapRestaurant[];
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  /** Opens the search UI without changing the map filters. */
  onSearchOpen: () => void;
}

interface Props extends MapSearchState {
  detailOpen: boolean;
  onDraftChange: (active: boolean) => void;
  openingSpots?: MapRestaurant[];
  onRestaurantClick: (spot: MapRestaurant, origin: 'search' | 'list') => void;
  locale: string;
  locateControl: ReactNode;
}

export default function MapSearchToolbar({ openingSpots, detailOpen, onDraftChange, search, searchOpen, setSearchOpen, onSearchOpen, onSearchChange,
  suggestTerms, suggestSpots, alternatives, onRestaurantClick, locale, locateControl }: Props) {
  const searchLabel = locale === 'en' ? 'Search' : 'Suche';
  /* What is typed but not sent yet. The suggestions follow it; the list and the
     pins wait for Enter — a list that changes with every letter is restless,
     and what you look for is usually one spot. Follows `search` when that
     changes elsewhere (a picked suggestion, a cleared filter). */
  const [draft, setDraft] = useState(search);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const appliedSearch = useRef(search);
  const showQuery = useCallback((value: string) => {
    if (searchInputRef.current) searchInputRef.current.value = value;
    setDraft(value);
  }, []);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const searchGroup = useRef<HTMLDivElement>(null);
  // A suggestion is a temporary visit. Keep the unsubmitted text separate
  // from the query filtering the map so neighbouring pins remain available.
  const pendingSearch = useRef<{ query: string; scrollTop: number } | null>(null);
  const suggesting = !suggestionsDismissed && Boolean(draft.trim()) && draft !== search;
  useLayoutEffect(() => {
    onDraftChange(suggesting);
  }, [suggesting, onDraftChange]);
  const suggestions = useMemo(
    () => (suggesting ? suggestSpots(draft) : []),
    [suggesting, suggestSpots, draft]
  );
  const terms = useMemo(() => suggesting ? suggestTerms(draft) : [], [draft, suggesting, suggestTerms]);
  const fallback = useMemo(() => suggesting && !suggestions.length && !terms.length
    ? alternatives(draft) : undefined, [alternatives, draft, suggesting, suggestions.length, terms.length]);
  function submitSearch(query: string) {
    pendingSearch.current = null;
    const value = query.trim();
    showQuery(value);
    onSearchChange(value);
    setSearchOpen(false);
    searchInputRef.current?.blur();
  }
  const pickSuggestion = useCallback(
    (r: MapRestaurant) => {
      pendingSearch.current = {
        query: draft,
        scrollTop: searchGroup.current?.querySelector('ul')?.scrollTop ?? 0,
      };
      showQuery(search);
      searchInputRef.current?.blur();
      onRestaurantClick(r, 'search');
    },
    [draft, onRestaurantClick, search, showQuery]
  );

  /* The search field takes focus without moving the page. With `autoFocus` iOS
     Safari scrolls the document to "reveal" the field — it is fixed over the
     map strip and never needs revealing — and the keyboard going away moves it
     again, so every tap on the magnifier would walk the list further down.
     Focus with preventScroll, and for as long as the keyboard takes to come and
     go, put back any scroll that happened without a finger on the screen. */
  const searchId = useId();
  useLayoutEffect(() => {
    const form = searchInputRef.current?.form;
    if (!form) return;
    const controller = new AbortController();
    watchSearchFocus(form, controller.signal);
    return () => controller.abort();
  }, []);
  // Keep the native field authoritative while typing. A render for the pins
  // or suggestions must never replace characters the browser already accepted.
  const adoptedSearch = useRef(false);
  useLayoutEffect(() => {
    const input = searchInputRef.current;
    if (!input) return;
    if (!adoptedSearch.current) {
      adoptedSearch.current = true;
      setDraft(input.value);
      setSuggestionsDismissed(input.hasAttribute('data-dismissed'));
      delete input.dataset.dismissed;
      if (document.activeElement === input) onSearchOpen();
    } else if (appliedSearch.current !== search) {
      input.value = search;
      setDraft(search);
    }
    appliedSearch.current = search;
  }, [onSearchOpen, search]);
  useEffect(() => {
    const input = searchInputRef.current;
    if (!input?.dataset.openingSpot) return;
    const picked = openingSpots?.find(r => r._id === input.dataset.openingSpot);
    const origin = input.dataset.openingOrigin;
    delete input.dataset.openingSpot;
    delete input.dataset.openingOrigin;
    if (!picked) return;
    if (origin === 'search') {
      pendingSearch.current = { query: input.value, scrollTop: Number(input.dataset.openingScroll ?? 0) };
      delete input.dataset.openingScroll;
      showQuery(search);
    }
    onRestaurantClick(picked, origin === 'search' ? 'search' : 'list');
  }, [openingSpots, onRestaurantClick, search, showQuery]);
  // Both the detail arrow and browser Back leave the detail view. Changing
  // the selected pin or opening a Must Eat within it does not.
  useLayoutEffect(() => {
    const saved = pendingSearch.current;
    if (detailOpen || !saved) return;
    pendingSearch.current = null;
    showQuery(saved.query);
    setSuggestionsDismissed(false);
    onSearchOpen();
    searchInputRef.current?.focus({ preventScroll: true });
    if (!saved.scrollTop) return;
    const frame = requestAnimationFrame(() => {
      const list = searchGroup.current?.querySelector('ul');
      if (list) list.scrollTop = saved.scrollTop;
    });
    return () => cancelAnimationFrame(frame);
  }, [detailOpen, onSearchOpen, showQuery]);

  const searchVisible = searchOpen || Boolean(search);
  /* Only an actual open or close holds the page — not the first render (nor
     its strict-mode re-run). */
  const searchWasVisibleRef = useRef(searchVisible);
  useEffect(() => {
    if (searchWasVisibleRef.current === searchVisible) return;
    searchWasVisibleRef.current = searchVisible;
    if (!window.matchMedia('(max-width: 767.98px)').matches) {
      if (searchVisible && searchOpen) searchInputRef.current?.focus({ preventScroll: true });
      return;
    }
    const heldY = window.scrollY;
    let touching = false;
    const onTouchStart = () => {
      touching = true;
    };
    const onScroll = () => {
      if (touching || Math.abs(window.scrollY - heldY) < 1) return;
      window.scrollTo({ top: heldY, behavior: 'instant' });
    };
    if (searchVisible && searchOpen) searchInputRef.current?.focus({ preventScroll: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    const done = window.setTimeout(() => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', onTouchStart);
    }, KEYBOARD_SETTLE_MS);
    return () => {
      window.clearTimeout(done);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchstart', onTouchStart);
    };
  }, [searchVisible, searchOpen]);

  return (
    <div className={controlStyles.searchGroup} ref={searchGroup} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setSuggestionsDismissed(true);
    }} onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Escape' && suggesting) {
        event.preventDefault();
        searchInputRef.current?.focus({ preventScroll: true });
        setSuggestionsDismissed(true);
        return;
      }
      if (searchInputRef.current) moveSuggestion(event.nativeEvent, event.currentTarget, searchInputRef.current);
    }}>
      <form
        role="search" suppressHydrationWarning
        className={controlStyles.mapSearchToolbar}
        /* Am Telefon zu, bis jemand sucht: nur Lupe und Standort. */
        data-collapsed={searchVisible || draft ? undefined : ''}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        // React replays a native submit made while the app is still loading.
        // Read the submitted value, which can precede the first React change event.
        action={(fields) => {
          const query = String(fields.get('map-search') ?? '');
          submitSearch(query);
        }}
      >
        <label
          htmlFor={searchId}
          className={controlStyles.mapSearchGlass}
          onClick={(event) => {
            event.preventDefault();
            searchInputRef.current?.focus({ preventScroll: true });
          }}
        >
          <SearchGlassIcon className={controlStyles.mapSearchIcon} />
        </label>
        <input
          id={searchId}
          ref={searchInputRef}
          type="search"
          enterKeyHint="search"
          name="map-search"
          defaultValue={search}
          onChange={e => { setSuggestionsDismissed(false); setDraft(e.target.value); }}
          onFocus={() => { setSuggestionsDismissed(false); onSearchOpen(); }}
          onBlur={() => {
            if (!search && !draft) setSearchOpen(false);
          }}
          placeholder={locale === 'en' ? 'Spot, area, dish' : 'Spot, Kiez, Gericht'}
          className={controlStyles.mapSearchInput}
          aria-label={searchLabel}
          autoComplete="off"
        />
        {!draft && locateControl}
        {!draft && !search && <button type="button" className={controlStyles.mapSearchClear}
          hidden data-first-clear="" suppressHydrationWarning aria-label={locale === 'en' ? 'Clear search' : 'Suche zurücksetzen'}>
          <CloseIcon />
        </button>}
        {(draft || search) && <button
          type="button"
          className={controlStyles.mapSearchClear}
          onClick={() => {
            pendingSearch.current = null;
            showQuery('');
            onSearchChange('');
            setSearchOpen(false);
          }}
          aria-label={locale === 'en' ? 'Clear search' : 'Suche zurücksetzen'}
        >
          <CloseIcon />
        </button>}
      </form>
      <div style={{ display: 'contents' }} data-first-suggestions=""
        data-style={JSON.stringify({
          box: controlStyles.mapSearchSuggestions, list: controlStyles.mapSearchSuggestionList,
          button: controlStyles.mapSearchSuggestion, name: controlStyles.mapSearchSuggestionName,
          meta: controlStyles.mapSearchSuggestionMeta, heading: controlStyles.suggestionHeading, empty: controlStyles.mapSearchSuggestionNone,
        })}
        suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }} />
      {suggesting && (
        <MapSearchSuggestions
          query={draft}
          spots={fallback?.spots ?? suggestions}
          heading={fallback && alternativeLabel(fallback.kind, locale === 'en' ? 'en' : 'de')}
          terms={terms}
          onTerm={submitSearch}
          locale={locale === 'en' ? 'en' : 'de'}
          onPick={pickSuggestion}
        />
      )}
    </div>
  );
}

'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { MapMustEat, MapRestaurant } from '@/lib/types';
import type { SheetView } from './useMapSheet';
import { freshestMustEat } from './freshestMustEat';
import { resolveAdjacent } from './pager';
import { currentUrl, urlWithParams } from './mapFilterParams';
import { resolveDetailHistory, type DetailView } from './detailHistory';

/** How a spot named by the URL gets opened: MapSection's own open handlers. */
export interface DetailOpeners {
  restaurant: (restaurant: MapRestaurant) => void;
  mustEat: (mustEat: MapMustEat) => void;
}

interface Options {
  isActive: boolean;
  /** The ?r= spot the server already rendered open, if any. */
  initialRestaurant: MapRestaurant | null;
  initialMustEat: MapMustEat | null;
  sheetView: SheetView;
  restaurants: MapRestaurant[];
  mustEats: MapMustEat[];
  unlockedIds: Set<string>;
  scrollListToAnchor: (target: 'peek' | 'mid' | 'full', behavior?: ScrollBehavior) => void;
  /** Closes whichever detail is open (MapSection keeps it pointed right). */
  dismissDetailRef: RefObject<() => void>;
  openRef: RefObject<DetailOpeners>;
}

/**
 * Which detail is open and how it relates to the URL and the history stack:
 * the selection (restaurant or must-eat), both pagers, the ?r= / ?me= sync
 * with its history entry, and the back/forward gestures that close or reopen
 * a detail. Opening and closing themselves stay in MapSection — they move the
 * camera, the sheet and the list, which is MapSection's choreography.
 */
export function useDetailSelection({
  isActive,
  initialRestaurant,
  initialMustEat,
  sheetView,
  restaurants,
  mustEats,
  unlockedIds,
  scrollListToAnchor,
  dismissDetailRef,
  openRef,
}: Options) {
  // Both deep links open in the server HTML with the same sheet geometry as on hydration.
  const [selectedRestaurant, setSelectedRestaurant] = useState<MapRestaurant | null>(initialRestaurant);
  const [selectedMustEat, setSelectedMustEat] = useState<MapMustEat | null>(initialMustEat);

  const sheetViewRef = useRef(sheetView);
  sheetViewRef.current = sheetView;
  /* Set when the trip to the list still has to survive a history traversal —
     consumed by the popstate handler further down. */
  const listAnchorPendingRef = useRef(false);

  /* Keep the open detail in the URL (?r=<slug> / ?me=<id>) so pull-to-refresh
     restores it via the deep-link path, and open details are shareable.
     useMapDeepLinks leaves the params; its consumed-guards prevent same-session
     re-triggers.

     The base spot and a card opened from it can be unwound independently.
     Only the base entry determines whether we can pop back to the list. */
  const detailEntryPushedRef = useRef(false);
  const [cardParent, setCardParent] = useState<string>();
  const [relatedParent, setRelatedParent] = useState<string | null>(null);
  const openRelated = useCallback((target: MapRestaurant) => {
    if (!selectedRestaurant || selectedRestaurant._id === target._id) return;
    const params = new URLSearchParams(location.search);
    params.delete('me');
    params.set('r', target.slug);
    const state = { ...history.state, eatThisParent: selectedRestaurant.name };
    delete state.eatThisFilterBase;
    history.pushState(state, '', urlWithParams(params));
    setRelatedParent(selectedRestaurant.name);
    openRef.current.restaurant(target);
  }, [selectedRestaurant, openRef]);
  const pendingSpotUrlRef = useRef<string | null>(null);
  /* Gesetzt, wenn eine Sucheingabe das Detail schließt (siehe
     handleSearchChange in MapSection). Der normale Schließweg poppt unseren History-Eintrag,
     und der popstate wendet den ALTEN Filterzustand wieder an — die gerade
     getippte Query wäre damit im selben Moment weg, in dem sie die Liste
     zurückholt. In diesem einen Fall wird der Eintrag deshalb ersetzt statt
     gepoppt. */
  const detailClosedBySearchRef = useRef(false);
  const previousViewRef = useRef<DetailView>(initialRestaurant ? 'restaurant' : initialMustEat ? 'mustEat' : 'list');
  useEffect(() => {
    if (!isActive || typeof window === 'undefined') return;
    const previous = previousViewRef.current;
    const wasDetail = previous !== 'list';
    const params = new URLSearchParams(window.location.search);
    const hasPendingDetailParam = params.has('r') || params.has('me');
    /* List view + a detail param + nothing selected is ambiguous: either a
       soft-navigated deep link useMapDeepLinks hasn't consumed yet (leave the
       param alone) or a detail the user just closed (strip it). wasDetail tells
       them apart. */
    if (
      sheetView !== 'detail' &&
      !wasDetail &&
      hasPendingDetailParam &&
      !selectedRestaurant?.slug &&
      !selectedMustEat?._id
    ) {
      return;
    }
    let view: DetailView = 'list';
    if (sheetView === 'detail' && selectedMustEat?._id) {
      view = previous === 'restaurant' || previous === 'nestedCard' ? 'nestedCard' : 'mustEat';
      params.delete('r');
      params.set('me', selectedMustEat._id);
    } else if (sheetView === 'detail' && selectedRestaurant?.slug) {
      view = 'restaurant';
      params.delete('me');
      params.set('r', selectedRestaurant.slug);
    } else {
      params.delete('r');
      params.delete('me');
    }
    // Forward can reopen a different card after paging. Its parent is
    // the restaurant entry immediately below the deck in browser history.
    if (view !== 'nestedCard') setCardParent(view === 'restaurant' ? selectedRestaurant?.name : undefined);
    previousViewRef.current = view;
    const next = urlWithParams(params);
    const current = currentUrl();
    const closedBySearch = detailClosedBySearchRef.current;
    const action = resolveDetailHistory({
      view,
      previous,
      urlChanged: next !== current,
      pushed: detailEntryPushedRef.current,
      closedBySearch,
    });

    if (view === 'restaurant') setRelatedParent(window.history.state?.eatThisParent ?? null);
    if (sheetView !== 'detail') {
      setRelatedParent(null);
      detailEntryPushedRef.current = false;
      detailClosedBySearchRef.current = false;
      /* Only a real traversal can undo the trip to the list — see the popstate
         handler, which is where the scroll then happens. */
      if (action !== 'back' && action !== 'backToList') listAnchorPendingRef.current = false;
    } else if (action === 'push' && previous === 'list') {
      detailEntryPushedRef.current = true;
    }

    if (action === 'push') {
      // Only the list entry owns the return to the unfiltered map.
      const state = { ...window.history.state };
      delete state.eatThisFilterBase;
      window.history.pushState(state, '', next);
    } else if (action === 'replace') {
      const state = { ...window.history.state };
      if (view === 'list') delete state.eatThisParent;
      window.history.replaceState(state, '', next);
    }
    else if (action === 'back') window.history.back();
    else if (action === 'backToList') window.history.go(-2);
    else if (action === 'backToSpot') {
      // The restaurant row may target a different spot after paging.
      // Reuse the parent entry without adding a duplicate spot.
      pendingSpotUrlRef.current = next;
      window.history.back();
    }
  }, [isActive, sheetView, selectedRestaurant?.slug, selectedRestaurant?.name, selectedMustEat?._id]);

  /* Die offene Sheet hält ein Objekt aus der Payload, die beim Öffnen da war.
     Kommt eine neue herein — Refetch nach der Anmeldung, geänderte Sanity-Daten
     —, wird das Objekt ausgetauscht, statt bis zum Schließen und Wiederöffnen
     auf dem alten Stand zu stehen. */
  useEffect(() => {
    if (!selectedRestaurant) return;
    const fresh = restaurants.find((r) => r._id === selectedRestaurant._id);
    if (fresh && fresh !== selectedRestaurant) setSelectedRestaurant(fresh);
  }, [restaurants, selectedRestaurant]);

  /* Das geöffnete Must Eat folgt der frischesten Payload: der Deep-Link greift
     den Datensatz des ersten Effekt-Durchlaufs, und der führt verdeckte Karten
     gestrippt (siehe freshestMustEat). */
  useEffect(() => {
    if (!selectedMustEat) return;
    const fresh = freshestMustEat(mustEats, selectedMustEat);
    if (fresh !== selectedMustEat) setSelectedMustEat(fresh);
  }, [mustEats, selectedMustEat]);

  // Global must-eat pager: neighbours within the full, unfiltered must-eat
  // list. Paging swaps the selection in place.
  const mustEatPagerAdjacent = useMemo(
    () =>
      selectedMustEat
        ? resolveAdjacent(mustEats, selectedMustEat._id)
        : { index: -1, prev: null, next: null },
    [mustEats, selectedMustEat]
  );
  /* Zählstand für den Zoom („3 / 25") — memoisiert, weil die Lightbox ihn als
     Objekt bekommt und ihr Inneres darauf memoisiert ist. */
  const mustEatPagerPosition = useMemo(
    () =>
      mustEatPagerAdjacent.index >= 0
        ? { index: mustEatPagerAdjacent.index + 1, count: mustEats.length }
        : undefined,
    [mustEatPagerAdjacent.index, mustEats.length]
  );
  /* Stand der Sammlung für die Bühne des Aufdeckens („12 / 25") — offene
     gegen alle Karten, wie der „Alle"-Reiter im Profil zählt. */
  const mustEatCollection = useMemo(
    () => ({
      count: mustEats.reduce((n, m) => (unlockedIds.has(m._id) ? n + 1 : n), 0),
      total: mustEats.length,
    }),
    [mustEats, unlockedIds]
  );

  /* Browser navigation can change levels within the detail sheet. Keep
     the original list, camera and search untouched until the base closes. */
  const popStateHandlersRef = useRef({ restaurants, mustEats, selectedRestaurant });
  popStateHandlersRef.current = { restaurants, mustEats, selectedRestaurant };
  const openFromUrl = (slug: string | null, mustEatId: string | null) => {
    const { restaurants: rows, mustEats: mes } = popStateHandlersRef.current;
    if (mustEatId) {
      const target = mes.find((m) => m._id === mustEatId);
      if (target) openRef.current.mustEat(target);
      return;
    }
    if (!slug) return;
    const target = rows.find((r) => r.slug === slug);
    if (target) openRef.current.restaurant(target);
  };
  const openFromUrlRef = useRef(openFromUrl);
  openFromUrlRef.current = openFromUrl;

  useEffect(() => {
    if (!isActive || typeof window === 'undefined') return;
    const onPopState = () => {
      const pendingSpotUrl = pendingSpotUrlRef.current;
      if (pendingSpotUrl) {
        pendingSpotUrlRef.current = null;
        if (pendingSpotUrl !== currentUrl()) {
          window.history.replaceState(window.history.state, '', pendingSpotUrl);
        }
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('r');
      const mustEatId = params.get('me');
      const detailOpen = sheetViewRef.current === 'detail';
      if (!slug && !mustEatId) {
        if (!detailOpen) {
          /* Tail end of a close we already ran: the list is on screen and this
             is the detail entry being popped behind it. ScrollRestorer
             (app/components/ScrollRestorer.tsx) restores the popped-to entry's
             saved position inside this same dispatch — the map stop, for a spot
             opened from a marker. rAF puts the trip to the list after it. */
          if (listAnchorPendingRef.current) {
            listAnchorPendingRef.current = false;
            requestAnimationFrame(() => scrollListToAnchor('mid'));
          }
          return;
        }
        detailEntryPushedRef.current = false;
        dismissDetailRef.current();
        return;
      }
      // A gallery or another overlay may have closed on the same detail.
      if (detailOpen && previousViewRef.current === 'restaurant' && slug) {
        setRelatedParent(window.history.state?.eatThisParent ?? null);
        if (popStateHandlersRef.current.selectedRestaurant?.slug === slug) return;
      } else if (detailOpen && previousViewRef.current !== 'restaurant' && !slug) return;
      openFromUrlRef.current(slug, mustEatId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isActive, scrollListToAnchor, dismissDetailRef]);

  const viewCardRestaurant = useCallback(() => {
    if (!selectedMustEat) return;
    const target = restaurants.find(r => r._id === selectedMustEat.restaurant._id);
    if (target) openRef.current.restaurant(target);
  }, [openRef, restaurants, selectedMustEat]);

  const closeCard = useCallback(() => {
    // All swipes share one entry above the original spot. A standalone
    // card has no parent on the map, so its X opens the visible spot.
    if (previousViewRef.current === 'nestedCard') window.history.back();
    else viewCardRestaurant();
  }, [viewCardRestaurant]);

  return {
    openRelated,
    relatedParent,
    cardParent,
    closeCard,
    viewCardRestaurant,
    selectedRestaurant,
    setSelectedRestaurant,
    selectedMustEat,
    setSelectedMustEat,
    mustEatPagerAdjacent,
    mustEatPagerPosition,
    mustEatCollection,
    detailEntryPushedRef,
    detailClosedBySearchRef,
    listAnchorPendingRef,
  };
}

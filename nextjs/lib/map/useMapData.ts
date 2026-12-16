'use client';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { selectVisibleMustEats } from '@/lib/must-eat/visible-cards';
import { loadDb } from '@/lib/firebase/loadDb';
import type { MapRestaurant, MapMustEat } from '../types';
import type { CategoryDef } from '../categories';
import type { InitialMapData } from './server-initial-map-data';
import { sortByCardNumber } from './cardOrder';
import {
  readMapCache,
  seedUidBeforeAuth,
  writeMapCache,
  type CachedMapData,
} from './map-data-cache';

interface UseMapDataArgs {
  uid: string | null;
  authLoading: boolean;
  /** `useAuth().firebaseUid`: lets the fetch start while the image session
   *  is still syncing, instead of after it. Omitted, the fetch waits for
   *  `authLoading` to clear. */
  firebaseUid?: string | null;
  /** Optional SSR-supplied initial state. When set, the hook hydrates with
   *  this data instead of empty arrays + loading: true. Anon visitors then
   *  skip the initial fetch entirely; signed-in users still refetch on mount
   *  to pull the cards their account has face up. */
  initialMapData?: InitialMapData;
  includeAlbum?: boolean;
}

interface MapData {
  restaurants: MapRestaurant[];
  /** A catalog response has arrived since this hook mounted. */
  hasFetchedRestaurants: boolean;
  mustEats: MapMustEat[];
  archivedMustEats: MapMustEat[];
  categories: CategoryDef[];
  /** Total restaurant count in Sanity — independent of trial cap / entitlements.
   *  Surfaced so the sheet-count-mini reads catalog size, not filtered result. */
  totalCount: number;
  /** Ob diesem Konto der ganze Katalog offensteht — Admin oder all-berlin.
   *  Kommt vom Server, weil der Client es nicht entscheiden kann: der
   *  Admin-Zugang haengt an ADMIN_EMAILS plus verifizierter Adresse, und das
   *  Konto, das ihn nutzt, hat weder Claim noch Entitlement-Dokument. */
  fullCatalog: boolean;
  /** Die Karten, die fuer diesen Betrachter offen liegen — das oeffentliche
   *  Schaufenster, und bei einem Konto obendrein alles,
   *  was es vor Ort aufgedeckt, geschenkt bekommen oder gekauft hat. Alle
   *  uebrigen Karten rendern als Kartenruecken. */
  revealedMustEatIds: Set<string>;
  loading: boolean;
  /** The uid the payload currently in hand was fetched FOR — null while it is
   *  the anonymous view. It exists so a sheet can tell "this viewer is signed
   *  in" apart from "the map already knows that", which are not the same
   *  moment: auth resolves in a few hundred ms, the refetch behind it takes
   *  longer, and in between every card the account owns still renders as a
   *  card back to code that only checks the uid. */
  dataUid: string | null;
  error: string | null;
  refetch: () => void;
  /** Swap a single must-eat in place — used after an on-site reveal, where the
   *  /api/must-eat-reveal response carries the full card data that the bulk
   *  payload ships stripped (covered cards have no dish/image). */
  mergeMustEat: (m: MapMustEat) => void;
}

// useLayoutEffect on the client (runs before the browser paints, so the
// cache-seed below shows no anon flash), useEffect on the server (avoids the
// "useLayoutEffect does nothing on the server" warning during SSR).
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const EMPTY_ARCHIVE: MapMustEat[] = [];

export function useMapData({
  uid,
  authLoading,
  firebaseUid,
  initialMapData,
  includeAlbum = false,
}: UseMapDataArgs): MapData {
  // First paint must match the SSR output (the anon `initialMapData`): the
  // server cannot read the per-uid localStorage cache. The signed-in cache is
  // swapped in by a layout effect right after hydration, before paint; the live
  // /api/map-data fetch reconciles afterwards.
  const [restaurants, setRestaurants] = useState<MapRestaurant[]>(
    initialMapData?.restaurants ?? []
  );
  const [hasFetchedRestaurants, setHasFetchedRestaurants] = useState(false);
  /* In Kartenreihenfolge, egal woher die Liste kommt: das Must-Eat-Detail
     blaettert durch genau diese Liste („3 / 39"). */
  const [mustEats, setMustEats] = useState<MapMustEat[]>(() =>
    sortByCardNumber(initialMapData?.mustEats ?? [])
  );
  const [archivedMustEats, setArchivedMustEats] = useState<MapMustEat[]>(EMPTY_ARCHIVE);
  const [categories, setCategories] = useState<CategoryDef[]>(initialMapData?.categories ?? []);
  const [totalCount, setTotalCount] = useState(initialMapData?.totalCount ?? 0);
  // Nie aus dem SSR-Anon-View: der kennt kein Konto.
  const [fullCatalog, setFullCatalog] = useState(false);
  const [revealedMustEatIds, setRevealedMustEatIds] = useState<Set<string>>(
    () => new Set<string>(initialMapData?.revealedMustEatIds ?? [])
  );
  // With SSR data we're not loading on first paint. Otherwise show loading
  // until the fetch lands.
  const [loading, setLoading] = useState(!initialMapData);
  /* Starts null: SSR ships the anonymous view, and the localStorage seed below
     is the only thing that can hand us a signed-in payload before a fetch. */
  const [dataUid, setDataUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bump when refetch() is invoked to re-fire the fetch effect.
  const [tick, setTick] = useState(0);
  const refetch = useCallback(() => setTick((n) => n + 1), []);
  const mergeMustEat = useCallback((m: MapMustEat) => {
    setMustEats((prev) => prev.map((x) => (x._id === m._id ? m : x)));
  }, []);

  /* Fetches are numbered. A response shows as soon as it lands, unless a newer
     one is already on screen or the account changed meanwhile (sign-out during
     a fetch). The listeners below refetch right after the first fetch starts;
     its answer still paints first instead of waiting for theirs. */
  const latestReqRef = useRef(0);
  const appliedReqRef = useRef(0);
  /* The account the fetch runs for. Firebase knows it a round trip before
     `uid` is released (AuthContext syncs the image session first), and
     /api/map-data needs only the ID token, so the fetch starts then.
     `undefined` = not known yet. Display still waits for `uid`
     (selectVisibleMustEats), so nothing shows early. */
  const fetchUid: string | null | undefined = authLoading ? firebaseUid : uid;
  const fetchUidRef = useRef(fetchUid);
  fetchUidRef.current = fetchUid;

  // Post-hydration cache seed (client-only). Reading localStorage during render
  // would mismatch the server; doing it here keeps first render == SSR while
  // still showing a returning signed-in user their cached tier before paint.
  const seededCacheRef = useRef(false);
  useIsomorphicLayoutEffect(() => {
    if (seededCacheRef.current) return;
    seededCacheRef.current = true;
    const cached = readMapCache(uid ?? seedUidBeforeAuth());
    if (!cached) return;
    // The cache replaces the SSR view. Even if auth resolves anonymous,
    // reconcile it with the public payload instead of keeping stripped cards.
    skipInitialAnonFetchRef.current = false;
    setRestaurants(cached.restaurants);
    setMustEats(sortByCardNumber(cached.mustEats));
    setCategories(cached.categories);
    setTotalCount(cached.totalCount);
    setFullCatalog(cached.fullCatalog === true);
    setRevealedMustEatIds(new Set<string>(cached.revealedMustEatIds ?? []));
    // The cache only ever holds a signed-in payload, written under the uid it
    // was fetched for — so it counts as current for exactly that uid.
    setDataUid(uid ?? seedUidBeforeAuth());
    setLoading(false);
    // Mount-only: the seed is a one-shot first-paint optimisation.
  }, []);

  // Anon-with-SSR mount-skip: if we hydrated with the SSR anon view AND the user
  // is anonymous, the data we already have IS the correct anon view — skip the
  // redundant initial fetch. Signed-in users resolve to a non-null uid, so the
  // `uid === null` guard in the effect keeps them from skipping (they refetch).
  const skipInitialAnonFetchRef = useRef(!!initialMapData);

  useEffect(() => {
    // Pause until the account is known — an anonymous fetch here would be
    // replaced by the account's fetch right away.
    if (fetchUid === undefined) return;
    const uid = fetchUid;

    if (skipInitialAnonFetchRef.current && uid === null && tick === 0) {
      skipInitialAnonFetchRef.current = false;
      setLoading(false);
      return;
    }
    skipInitialAnonFetchRef.current = false;

    const reqId = ++latestReqRef.current;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const headers: HeadersInit = {};
        if (uid) {
          const { auth } = await import('@/lib/firebase/config');
          const user = auth.currentUser;
          if (fetchUidRef.current !== uid || user?.uid !== uid) return;
          const token = await user.getIdToken();
          if (fetchUidRef.current !== uid || auth.currentUser?.uid !== uid) return;
          headers['Authorization'] = `Bearer ${token}`;
        }
        const url = includeAlbum && uid ? '/api/map-data?album=1' : '/api/map-data';
        const r = await fetch(url, { headers });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const json = await r.json();
        if (fetchUidRef.current !== uid || appliedReqRef.current > reqId) return;
        appliedReqRef.current = reqId;
        const next: CachedMapData = {
          restaurants: json.restaurants ?? [],
          mustEats: json.mustEats ?? [],
          categories: json.categories ?? [],
          totalCount: json.totalCount ?? 0,
          revealedMustEatIds: (json.revealedMustEatIds ?? []) as string[],
          fullCatalog: json.fullCatalog === true,
        };
        setRestaurants(next.restaurants);
        setHasFetchedRestaurants(true);
        setMustEats(sortByCardNumber(next.mustEats));
        setArchivedMustEats(json.archivedMustEats ?? EMPTY_ARCHIVE);
        setCategories(next.categories);
        setTotalCount(next.totalCount);
        setFullCatalog(next.fullCatalog === true);
        setRevealedMustEatIds(new Set<string>(next.revealedMustEatIds));
        setDataUid(uid);
        // Cache the signed-in payload so the next visit / reload paints instantly.
        if (uid) writeMapCache(uid, next);
      } catch (e) {
        if (latestReqRef.current !== reqId) return;
        setError((e as Error).message);
      } finally {
        if (latestReqRef.current === reqId) setLoading(false);
      }
    })();
  }, [fetchUid, tick, includeAlbum]);

  /* The hourly ID-token refresh runs the auth sync again for the same account.
     `fetchUid` does not change then, so refetch here: the response renews the
     image capability cookie, which lives shorter than a token. The first
     settle of an account needs no refetch — its fetch is already running. */
  const settledUidRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (authLoading) return;
    if (settledUidRef.current === uid && uid !== null) refetch();
    settledUidRef.current = uid;
  }, [authLoading, uid, refetch]);

  /* Nachladen, sobald dem Konto Karten zufallen (Kauf, Starter Pack,
     Einladungsbonus); alle drei schreiben in eine der Collections unten.

     Im Hook, nicht im Aufrufer: auch das Profil holt die Nutzlast hierüber, und
     dort löst ReferralToastListener das Starter Pack ein, während der erste
     Fetch schon läuft.

     Firestore ist code-gesplittet (loadDb) und wird erst hier geladen, damit es
     aus dem ersten Bundle der Startseite bleibt. */
  useEffect(() => {
    if (!uid) return;
    let active = true;
    const unsubs: (() => void)[] = [];
    void (async () => {
      const [{ collection, onSnapshot }, db] = await Promise.all([
        import('firebase/firestore'),
        loadDb(),
      ]);
      if (!active) return;
      for (const name of ['entitlements', 'referralBonuses'] as const) {
        const ref = collection(db, 'users', uid, name);
        /* Der erste Snapshot kommt sofort und loest damit einen zweiten Fetch
           direkt nach dem ersten aus. Der ist billig, und das Gegenstueck —
           ein Riegel, der die erste Lieferung ueberspringt — verpasst genau
           den Fall, fuer den der Listener da ist: das Dokument, das zwischen
           Fetch-Start und Snapshot-Anmeldung angelegt wurde. */
        unsubs.push(onSnapshot(ref, () => refetch()));
      }
    })();
    return () => {
      active = false;
      for (const unsub of unsubs) unsub();
    };
  }, [uid, refetch]);

  const visible = useMemo(() => selectVisibleMustEats(initialMapData, {
    uid, authLoading, live: { dataUid, mustEats, revealedMustEatIds },
  }), [initialMapData, uid, authLoading, dataUid, mustEats, revealedMustEatIds]);
  const visibleIds = useMemo(() => new Set(visible.revealedMustEatIds), [visible.revealedMustEatIds]);

  return {
    restaurants,
    hasFetchedRestaurants,
    mustEats: visible.mustEats,
    archivedMustEats: !authLoading && uid && dataUid === uid ? archivedMustEats : EMPTY_ARCHIVE,
    categories,
    totalCount,
    fullCatalog,
    revealedMustEatIds: visibleIds,
    loading,
    dataUid,
    error,
    refetch,
    mergeMustEat,
  };
}

import { visitTime } from './visitTime';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ListCenter } from './listCenter';
import type { MapRestaurant, MapCategory, MapMustEat } from '@/lib/types';
import { berlinNow, eveningService, isOpenAt } from './openingHours';
import { useBerlinMinute } from './useBerlinMinute';
import { searchRows, useMapSearchTerms } from './useMapSearchTerms';
import { buildCompletions } from './searchCompletions';
import { PRICE_BUCKETS, matchesPriceBucket, preferFullPriceRange, priceBucketOf } from './priceBuckets';
import { byMustEatsThenName, openFirst } from './listOrder';
import { MAP_FILTER_DEFAULTS, MUST_EATS_CATEGORY, type MapFilterState } from './mapFilterParams';
import {
  buildSearchIndex,
  matchesSearch,
  needsFuzzy,
  parseQuery,
  searchRank,
  searchAlternatives,
  orderSearchHits,
} from './spotSearch';

/**
 * Ab wie vielen Spots ein Bezirk im Filter erscheint.
 */
const BEZIRK_MIN_SPOTS = 5;
import { haversineDistance, MAP_RADII, type MapRadius, type RadiusCounts } from './distance';

interface Args {
  restaurants: MapRestaurant[];
  areaIds?: ReadonlySet<string> | null;
  radius?: MapRadius | null;
  mustEats?: MapMustEat[];
  deferredSearch?: boolean;
  searchOpen?: boolean;
  initialFilters?: MapFilterState;
  location: { lat: number; lng: number } | null;
  /** After a gesture, list and suggestions follow the map. Marker membership stays unchanged. */
  listCenter?: ListCenter | null;
  /** Die Berliner Uhrzeit, nach der die Liste Geöffnetes nach vorn stellt
   *  (openFirst). Fest für den Besuch, damit nichts unter dem Finger umsortiert;
   *  ohne Angabe zählt die Zeit beim ersten Rendern. */
  orderedAt?: Date;
}

function districtOf(r: MapRestaurant): string | null {
  return r.bezirk?.name ?? r.district ?? null;
}

/** The three pickable filters plus the open-now toggle — everything the chip
 *  rail holds. The search box narrows on top of it (see filterRestaurant). */
interface MapChipState {
  category: MapCategory;
  bezirk: string | null;
  /** Eine Preisstufen-ID aus PRICE_BUCKETS, nicht der Preis selbst. */
  price: string | null;
  search: string;
  openSpots: ((spot: MapRestaurant, category: string, search: string) => boolean) | null;
}

/** A picker dimension, i.e. a chip whose value is chosen from a list. */
export type FilterDimension = 'category' | 'bezirk' | 'price';

/** Treffer je Option unter Berücksichtigung der anderen Filter und der Suche. */
export interface MapOptionCounts {
  all: Record<FilterDimension, number>;
  timeCandidates: MapRestaurant[];
  /** Does the query match anything in the current catalogue before the chips? */
  hasQueryMatch: boolean;
  byValue: Record<FilterDimension, Map<string, number>>;
}

function serviceCalendar(r: MapRestaurant, category: string, search: string) {
  if (!r.categoryTips?.some(tip => tip.eveningWindow)) return r;
  return category === 'pizza' || /(?:^|[^\p{L}])pizza(?:$|[^\p{L}])/iu.test(search) ? eveningService(r) : r;
}

function countOptions(
  list: MapRestaurant[],
  base: MapChipState,
  matchesQuery: (r: MapRestaurant) => boolean
): MapOptionCounts {
  const byValue: Record<FilterDimension, Map<string, number>> = {
    category: new Map(),
    bezirk: new Map(),
    price: new Map(),
  };
  // Count each spot once, including spots without a price and those
  // listed in several categories.
  const all = { category: 0, bezirk: 0, price: 0 };
  const timeCandidates: MapRestaurant[] = [];
  let hasQueryMatch = false;
  const anyHours = { ...base, openSpots: null };
  const anyCategory = { ...base, category: 'All' };
  const anyDistrict = { ...base, bezirk: null };
  const anyPrice = { ...base, price: null };
  const bump = (into: Map<string, number>, key: string) => into.set(key, (into.get(key) ?? 0) + 1);

  for (const r of list) {
    if (!matchesQuery(r)) continue;
    hasQueryMatch = true;
    // Each dimension is counted with its own chip lifted — otherwise every
    // row but the active one reads 0.
    if (matchesChips(r, anyHours)) timeCandidates.push(serviceCalendar(r, base.category, base.search));
    if (matchesChips(r, anyCategory)) {
      all.category++;
      for (const slug of new Set(r.categories?.map(c => c.slug))) {
        if (slug && slug !== MUST_EATS_CATEGORY && (!base.openSpots || base.openSpots(r, slug, base.search))) {
          bump(byValue.category, slug);
        }
      }
      if (r.mustEatCount > 0) bump(byValue.category, MUST_EATS_CATEGORY);
    }
    if (matchesChips(r, anyDistrict)) {
      all.bezirk++;
      const d = districtOf(r);
      if (d) bump(byValue.bezirk, d);
    }
    if (matchesChips(r, anyPrice)) {
      all.price++;
      const bucket = priceBucketOf(r);
      if (bucket) bump(byValue.price, bucket);
    }
  }
  return { byValue, all, timeCandidates, hasQueryMatch };
}

/** Pulled out of `filterRestaurant` so the same rules can answer a
 *  hypothetical — "how many spots if the Bezirk were Neukölln instead" — which
 *  is what puts a count on every picker row. */
function matchesChips(r: MapRestaurant, s: MapChipState): boolean {
  if (s.category === MUST_EATS_CATEGORY) {
    if (!(r.mustEatCount > 0)) return false;
  } else if (s.category !== 'All' && !r.categories?.some((c) => c.slug === s.category)) {
    return false;
  }
  if (s.bezirk && districtOf(r) !== s.bezirk) return false;
  if (s.price && !matchesPriceBucket(r, s.price)) return false;
  if (s.openSpots && !s.openSpots(r, s.category, s.search)) return false;
  return true;
}

const NO_MUST_EATS: MapMustEat[] = [];

export function useMapFilters({
  restaurants: catalogue,
  areaIds: viewportIds,
  radius,
  mustEats = NO_MUST_EATS,
  deferredSearch = false,
  searchOpen = false,
  initialFilters = MAP_FILTER_DEFAULTS,
  location,
  listCenter = null,
  orderedAt,
}: Args) {
  // Use raw metres, not the rounded display label. GPS-derived IDs stay
  // inside this hook and never enter the saved map session.
  const distances = useMemo(() => location && new Map(catalogue.map(r =>
    [r._id, haversineDistance(location.lat, location.lng, r.lat, r.lng)]
  )), [location, catalogue]);
  const areaIds = useMemo(() => radius && distances
    ? new Set(catalogue.filter(r => distances.get(r._id)! <= radius).map(r => r._id))
    : viewportIds, [viewportIds, distances, radius, catalogue]);
  const restaurants = useMemo(() => areaIds
    ? catalogue.filter(r => areaIds.has(r._id)) : catalogue, [catalogue, areaIds]);
  const [fallbackOrderedAt] = useState(() => orderedAt ?? berlinNow());
  const orderTime = orderedAt ?? fallbackOrderedAt;
  const [category, setCategory] = useState<MapCategory>(initialFilters.category);
  const [search, setSearch] = useState(initialFilters.search);
  const [bezirk, setBezirk] = useState(initialFilters.bezirk);
  const [price, setPrice] = useState(initialFilters.price);
  const [openOnly, setOpenOnly] = useState(initialFilters.openOnly);
  const minute = useBerlinMinute(!!openOnly);
  const openAt = useMemo(() => {
    if (typeof openOnly === 'string') return visitTime(openOnly, minute ?? orderTime);
    return openOnly ? minute ?? orderedAt : null;
  }, [openOnly, minute, orderTime, orderedAt]);
  useEffect(() => {
    if (minute && typeof openOnly === 'string' && !openAt) setOpenOnly(false);
  }, [openOnly, openAt, minute]);
  // The list, suggestions and three option counts share one check per spot
  // for the active minute. The initial list order uses its own fixed time.
  const openSpots = useMemo(
    () => {
      if (!openAt) return null;
      const open = new Set(catalogue.filter(r => isOpenAt(r, openAt)));
      return (r: MapRestaurant, category: string, query: string) => {
        if (!open.has(r)) return false;
        const service = serviceCalendar(r, category, query);
        return service === r || isOpenAt(service, openAt);
      };
    },
    [catalogue, openAt]
  );
  const chips = useMemo(() => ({ category, bezirk, price, openSpots, search }), [category, bezirk, price, openSpots, search]);


  /* Distinct district names across the catalogue — populates the Bezirk picker.
     Sorted alphabetically (German collation).

     Erst ab fünf Spots: Eine Auswahl, die einen einzigen Spot zurückgibt, ist
     keine Auswahl. Gezählt wird über den gesamten Katalog, nicht über die
     gerade gefilterte Menge: Sonst käme und ginge Wedding, je nachdem, was
     sonst noch aktiv ist. Die Spots selbst bleiben auf der Karte, in der Liste
     und in der Suche; nur der Filter zeigt ihren Bezirk nicht an. */
  const bezirkNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of catalogue) {
      const d = districtOf(r);
      if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([, n]) => n >= BEZIRK_MIN_SPOTS)
      .map(([name]) => name)
      .sort((a, b) => a.localeCompare(b, 'de'));
  }, [catalogue]);

  /* Die Preisstufen stehen in fester Reihenfolge (billig → teuer), nicht
     alphabetisch: bei einer Skala ist die Reihenfolge die Information. Eine
     Stufe, die im Katalog niemand trägt, fällt raus — anders als bei den
     Küchen kann hier nichts „fehlen", was jemand gesucht hätte. */
  const priceBucketIds = useMemo(() => {
    const present = new Set<string>();
    for (const r of catalogue) {
      const bucket = priceBucketOf(r);
      if (bucket) present.add(bucket);
    }
    return PRICE_BUCKETS.map((b) => b.id).filter((id) => present.has(id));
  }, [catalogue]);

  const terms = useMapSearchTerms(deferredSearch, searchOpen || Boolean(search.trim()));
  const searchable = useMemo(() => searchRows(catalogue, terms), [catalogue, terms]);

  // Vorschläge und abgeschickte Suche teilen sich den Index des aktuellen Katalogs.
  const getSearchIndex = useMemo(() => {
    let index: ReturnType<typeof buildSearchIndex> | undefined;
    return () => (index ??= buildSearchIndex(searchable, mustEats));
  }, [searchable, mustEats]);

  const tokens = useMemo(
    () => search.trim() ? parseQuery(search, getSearchIndex()) : [],
    [search, getSearchIndex]
  );

  /* Findet die exakte Suche im ganzen Katalog nichts, darf jedes Wort einen
     Buchstaben danebenliegen (needsFuzzy, dieselbe Regel wie die Vorschläge). */
  const fuzzy = useMemo(
    () => tokens.length > 0 && needsFuzzy(getSearchIndex(), tokens),
    [tokens, getSearchIndex]
  );

  const matchesQuery = useCallback(
    (r: MapRestaurant): boolean => {
      if (!tokens.length) return true;
      const entry = getSearchIndex().get(r._id);
      return Boolean(entry && matchesSearch(entry, tokens, fuzzy));
    },
    [tokens, getSearchIndex, fuzzy]
  );

  /* Suche und Chips zusammen: Wer einen Bezirk gewählt hat und dann tippt,
     sucht in diesem Bezirk. „pizza" in Neukölln zeigt Pizza in Neukölln. */
  const filterRestaurant = useCallback(
    (r: MapRestaurant): boolean =>
      matchesQuery(r) && matchesChips(r, chips),
    [chips, matchesQuery]
  );

  const radiusCounts = useMemo<RadiusCounts | null>(() => {
    if (!distances) return null;
    const counts = { all: 0, 500: 0, 1000: 0, 2000: 0 };
    for (const spot of catalogue) {
      if (!filterRestaurant(spot)) continue;
      counts.all++;
      const metres = distances.get(spot._id)!;
      for (const limit of MAP_RADII) if (metres <= limit) counts[limit]++;
    }
    return counts;
  }, [catalogue, distances, filterRestaurant]);

  const optionCounts = useMemo<MapOptionCounts>(
    () => countOptions(restaurants, chips, matchesQuery),
    [restaurants, chips, matchesQuery]
  );

  const nearestTo = useCallback(
    (list: MapRestaurant[], anchor: { lat: number; lng: number } | null) => {
      if (!anchor) return list;
      return list
        .map((spot) => ({
          spot,
          distance: haversineDistance(anchor.lat, anchor.lng, spot.lat, spot.lng),
        }))
        .sort((a, b) => a.distance - b.distance)
        .map(({ spot }) => spot);
    },
    []
  );
  const nearestFirst = useCallback(
    (list: MapRestaurant[]) => distances
      ? list.sort((a, b) => distances.get(a._id)! - distances.get(b._id)!) : list,
    [distances]
  );

  // Die Treffer. Sie speisen die Marker und die Kamera — die Liste hat ihre
  // eigene Ordnung, gleich darunter.
  const displayedRestaurants = useMemo(
    () => nearestFirst(restaurants.filter(filterRestaurant)),
    [restaurants, filterRestaurant, nearestFirst]
  );

  const outsideArea = useMemo(() => {
    if (!areaIds || displayedRestaurants.length) return;
    const matches = catalogue.filter(filterRestaurant);
    if (matches.length) return (radius ? nearestFirst(matches) : nearestTo(matches, listCenter)).slice(0, 3);
  }, [areaIds, displayedRestaurants, catalogue, filterRestaurant, nearestTo, listCenter, radius, nearestFirst]);

  /* Treffergüte vor Kartenausschnitt, dann vollständige Preisspannen
     im gewählten Budget. Bei Gleichstand entscheiden Öffnung und Nähe. */
  const sortTime = typeof openOnly === 'string' && openAt ? openAt : orderTime;
  const orderMatches = useCallback((spots: MapRestaurant[], query: string, words: ReturnType<typeof parseQuery>) => {
    const ordered = openFirst(
      listCenter
        ? nearestTo(spots, listCenter)
        : location ? spots : [...spots].sort(byMustEatsThenName),
      sortTime
    );
    preferFullPriceRange(ordered, price);
    const visible = listCenter?.visible;
    if (visible?.size) ordered.sort((a, b) => Number(visible.has(b._id)) - Number(visible.has(a._id)));
    if (!words.length) return ordered;
    const index = getSearchIndex();
    return orderSearchHits(ordered, query, spot => searchRank(index.get(spot._id)!, words));
  }, [listCenter, location, nearestTo, sortTime, getSearchIndex, price]);

  const listRestaurants = useMemo(() => orderMatches(displayedRestaurants, search, tokens),
    [displayedRestaurants, search, tokens, orderMatches]);

  /* Vorschläge fürs Suchfeld: was die Anfrage beim Abschicken in die Liste
     holen würde, also mit den Chips — wer einen Bezirk gewählt hat, sucht
     in diesem Bezirk (s. filterRestaurant). */
  const getCompletions = useMemo(() => {
    let complete: ReturnType<typeof buildCompletions> | undefined;
    return () => (complete ??= buildCompletions(searchable, mustEats, getSearchIndex()));
  }, [searchable, mustEats, getSearchIndex]);

  const suggestTerms = useCallback((query: string) => {
    if (query.trim().length < 2) return [];
    const draft = { ...chips, search: query };
    const eligible = restaurants.filter(r => matchesChips(r, draft));
    return getCompletions()(query, new Set(eligible.map(r => r._id)));
  }, [getCompletions, restaurants, chips]);

  const alternatives = useCallback((query: string, except?: FilterDimension | 'open') => {
    const draft = { ...chips, search: query };
    const relaxed = { ...draft };
    if (except === 'open') relaxed.openSpots = null;
    else if (except === 'category') relaxed.category = 'All';
    else if (except) relaxed[except] = null;
    // Only fall back outside the area if there are no spots at all inside.
    return searchAlternatives(restaurants.length ? restaurants : catalogue, getSearchIndex(), query,
      r => (!areaIds || areaIds.has(r._id)) && matchesChips(r, draft),
      except ? r => matchesChips(r, relaxed) : undefined);
  }, [restaurants, catalogue, areaIds, getSearchIndex, chips]);

  const suggest = useCallback((query: string) => {
    const index = getSearchIndex();
    const words = parseQuery(query, index);
    if (!words.length) return [];
    const allowTypos = needsFuzzy(index, words);
    const draft = { ...chips, search: query };
    const hits = restaurants.filter(r => {
      const entry = index.get(r._id);
      return entry && matchesSearch(entry, words, allowTypos) && matchesChips(r, draft);
    });
    return orderMatches(nearestFirst(hits), query, words);
  }, [restaurants, getSearchIndex, chips, nearestFirst, orderMatches]);

  return {
    category,
    setCategory,
    search,
    setSearch,
    searchTermsLoaded: !deferredSearch || Boolean(terms),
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
  };
}

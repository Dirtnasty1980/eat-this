import type { MapCategory, MapRestaurant } from '@/lib/types';
import { readOpenFilter, type OpenFilter } from './visitTime';
import { isPriceBucketId } from './priceBuckets';

/** The map filters, in the shape useMapFilters holds them. `bezirk` is a
 *  display value (a district NAME); the URL carries the district's slug
 *  instead, so the params stay readable and match the ?bezirk= links the
 *  bezirk pages already emit. `price` is a Preisstufen-ID („20"), die in
 *  beiden Richtungen dieselbe ist. */
export interface MapFilterState {
  category: MapCategory;
  bezirk: string | null;
  price: string | null;
  search: string;
  openOnly: OpenFilter;
  savedOnly: boolean;
}

/** Kein Sanity-Slug, sondern ein fester Eintrag, den nur die Karte kennt: alle
 *  Spots mit mindestens einer Must-Eat-Karte. Er steht im Kategorie-Picker
 *  ganz oben und reist als `?cat=must-eats` durch die URL wie jede Kategorie. */
export const MUST_EATS_CATEGORY = 'must-eats';

export const MAP_FILTER_DEFAULTS: MapFilterState = {
  category: 'All',
  bezirk: null,
  price: null,
  search: '',
  openOnly: false,
  savedOnly: false,
};

/* `cat` and `bezirk` are inbound params the kategorie, bezirk and guide pages
   link into the map with („Zur Map“), so their names and slug values are fixed.
   A parameter that is not in this list, such as an old `?cuisine=`, is ignored
   and the link shows the whole map. */
const MAP_FILTER_KEYS = ['cat', 'bezirk', 'price', 'q', 'open', 'saved'] as const;

// Campaign parameters don't change the opening camera or the selected spot.
export function hasMapViewParams(search: string) {
  const params = new URLSearchParams(search);
  return params.has('r') || params.has('me') || MAP_FILTER_KEYS.some(key => params.has(key));
}

/** The current URL with `params` swapped in, path and hash untouched. Both map
 *  URL writers — the filters here and the ?r=/?me= detail sync in MapSection —
 *  need it to compare against location before touching the history stack. */
export function urlWithParams(params: URLSearchParams): string {
  const qs = params.toString();
  return window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash;
}

export function currentUrl(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

/** Chips = everything except the search box. The two are split because only a
 *  chip earns a history entry — see the push rule in useMapFilterUrl. */
export function hasActiveChips(state: MapFilterState): boolean {
  return (
    state.category !== MAP_FILTER_DEFAULTS.category ||
    state.bezirk !== null ||
    state.price !== null ||
    !!state.openOnly ||
    state.savedOnly
  );
}

export function isDefaultFilterState(state: MapFilterState): boolean {
  return !hasActiveChips(state) && state.search === '';
}

/** Slug ⇄ display-value lookups, built from the restaurant rows themselves so
 *  a param only ever resolves to a value the filters can actually match. */
interface MapFilterIndex {
  bezirkNameBySlug: Map<string, string>;
  bezirkSlugByName: Map<string, string>;
  categorySlugByLower: Map<string, string>;
}

export function buildMapFilterIndex(rows: MapRestaurant[][]): MapFilterIndex {
  const index: MapFilterIndex = {
    bezirkNameBySlug: new Map(),
    bezirkSlugByName: new Map(),
    categorySlugByLower: new Map(),
  };
  for (const set of rows) {
    for (const r of set) {
      const name = r.bezirk?.name;
      const slug = r.bezirk?.slug;
      if (name && slug) {
        index.bezirkNameBySlug.set(slug.toLowerCase(), name);
        index.bezirkSlugByName.set(name, slug);
      }
      for (const c of r.categories ?? []) {
        if (c.slug) index.categorySlugByLower.set(c.slug.toLowerCase(), c.slug);
      }
    }
  }
  return index;
}

/** URL → filter state. Absent or unresolvable params fall back to the default,
 *  so the result is always the complete state the URL describes — which is what
 *  a popstate needs: backing out of `?cat=pizza` has to clear the category, not
 *  merely leave it alone. An unresolvable slug is dropped rather than applied;
 *  a filter nothing matches reads as a broken map. */
export function resolveMapFilterState(search: string, index: MapFilterIndex): MapFilterState {
  const params = new URLSearchParams(search);
  const state: MapFilterState = { ...MAP_FILTER_DEFAULTS };

  const cat = params.get('cat');
  if (cat) {
    const lower = cat.toLowerCase();
    const canonical =
      lower === MUST_EATS_CATEGORY ? MUST_EATS_CATEGORY : index.categorySlugByLower.get(lower);
    if (canonical) state.category = canonical;
  }

  const bezirk = params.get('bezirk');
  if (bezirk) {
    const name = index.bezirkNameBySlug.get(bezirk.toLowerCase());
    if (name) state.bezirk = name;
  }

  const price = params.get('price');
  if (price && isPriceBucketId(price)) state.price = price;

  state.search = params.get('q') ?? '';
  state.openOnly = readOpenFilter(params.get('open'));
  state.savedOnly = params.get('saved') === '1';

  return state;
}

// The first value also wins in URLSearchParams.get on the client.
export function initialMapSearch(
  query: Record<string, string | string[] | undefined>,
  restaurants: MapRestaurant[]
): MapFilterState | undefined {
  const params = new URLSearchParams();
  for (const key of MAP_FILTER_KEYS) {
    const value = query[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) params.set(key, first);
  }
  // Saved spots are private and only available after sign-in.
  if (params.get('saved') === '1') return;
  if (!params.size) return;
  const state = resolveMapFilterState(params.toString(), buildMapFilterIndex([restaurants]));
  return state.search.trim() || hasActiveChips(state) ? state : undefined;
}

/** Filter state → URL, in place on an existing URLSearchParams so ?r= / ?me=
 *  and anything else on the URL survive. Default values are removed, never
 *  written as empty — the clean `/map` URL is the shareable one. */
export function writeMapFilterParams(
  params: URLSearchParams,
  state: MapFilterState,
  index: MapFilterIndex
): void {
  for (const key of MAP_FILTER_KEYS) params.delete(key);

  if (state.category !== 'All') params.set('cat', state.category);
  if (state.bezirk) {
    const slug = index.bezirkSlugByName.get(state.bezirk);
    // No slug (a district the rows never named) cannot round-trip, so it stays
    // out of the URL rather than producing a link that silently drops it.
    if (slug) params.set('bezirk', slug);
  }
  if (state.price) params.set('price', state.price);
  if (state.search) params.set('q', state.search);
  if (state.openOnly) params.set('open', state.openOnly === true ? '1' : state.openOnly);
  if (state.savedOnly) params.set('saved', '1');
}

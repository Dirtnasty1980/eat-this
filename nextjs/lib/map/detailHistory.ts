export type DetailView = 'list' | 'restaurant' | 'mustEat' | 'nestedCard';

type DetailHistoryAction = 'none' | 'push' | 'replace' | 'back' | 'backToSpot' | 'backToList';

interface DetailHistoryState {
  view: DetailView;
  previous: DetailView;
  urlChanged: boolean;
  /** Did we push the base detail above the list? Deep links belong to the caller. */
  pushed: boolean;
  closedBySearch: boolean;
}

/** Pins share a spot entry. Cards opened from that spot share one more entry,
 *  so even after paging, Back returns to the spot that opened the stack. */
export function resolveDetailHistory({
  view,
  previous,
  urlChanged,
  pushed,
  closedBySearch,
}: DetailHistoryState): DetailHistoryAction {
  // Browser Back/Forward has already moved to the requested URL.
  if (!urlChanged) return 'none';
  if (view === 'list') {
    // Traversing would restore the old filters over the newly typed query.
    if (closedBySearch) return 'replace';
    if (previous === 'nestedCard') return pushed ? 'backToList' : 'backToSpot';
    return pushed ? 'back' : 'replace';
  }
  if (previous === 'restaurant' && view === 'nestedCard') return 'push';
  if (previous === 'nestedCard' && view === 'restaurant') return 'backToSpot';
  // A standalone ?me= link hands over its own entry to the restaurant.
  return previous === 'list' && !pushed ? 'push' : 'replace';
}

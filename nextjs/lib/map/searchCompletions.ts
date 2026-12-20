import type { SearchSpot, SearchDish } from './spotSearch';
import { normalizeForSearch } from './spotSearch';

export interface SearchCompletion {
  label: string;
  kind: 'street' | 'district' | 'dish' | 'term';
}

/** Built on first use. Each completion points to spots that can actually supply it. */
export function buildCompletions<T extends SearchDish>(restaurants: SearchSpot[], mustEats: T[]) {
  const entries = new Map<string, SearchCompletion & { folded: string; spots: Set<string> }>();
  function add(label: string | undefined, kind: SearchCompletion['kind'], spotId: string) {
    if (!label?.trim()) return;
    const folded = normalizeForSearch(label.trim());
    const key = (kind === 'dish' ? 'term' : kind) + ':' + folded;
    const entry = entries.get(key);
    if (entry) {
      entry.spots.add(spotId);
      if (kind === 'dish') Object.assign(entry, { kind, label });
    } else {
      entries.set(key, { label: label.trim(), kind, folded, spots: new Set([spotId]) });
    }
  }
  for (const r of restaurants) {
    const street = r.address?.split(',')[0].trim().replace(/\s+\d+\s*[a-z]?(?:\s*[-–/]\s*\d+[a-z]?)?$/i, '');
    add(street, 'street', r._id);
    add(r.bezirk?.name, 'district', r._id);
    add(r.district, 'district', r._id);
    // Only the editorial search index has delimited terms. Free description
    // text from newer spots is searchable but is never a display label.
    if (r.searchText?.includes(' | ')) {
      for (const term of r.searchText.split(' | ')) add(term, 'term', r._id);
    }
  }
  for (const card of mustEats) {
    if (card.restaurant?._id) add(card.dish, 'dish', card.restaurant._id);
  }
  return (query: string, eligible: Set<string>): SearchCompletion[] => {
    const typed = normalizeForSearch(query.trim());
    if (typed.length < 2) return [];
    const matches = [];
    for (const entry of entries.values()) {
      if (!entry.folded.startsWith(typed) && !entry.folded.includes(' ' + typed)) continue;
      if (!Array.from(entry.spots).some(id => eligible.has(id))) continue;
      matches.push(entry);
    }
    const rank = (word: string) => word === typed ? 0 : word.startsWith(typed) ? 1 : 2;
    return matches.sort((a, b) => rank(a.folded) - rank(b.folded) ||
      a.label.length - b.label.length || a.label.localeCompare(b.label, 'de')).slice(0, 5);
  };
}

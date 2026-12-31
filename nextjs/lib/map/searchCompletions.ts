import { streetName } from './streetName';
import type { SearchSpot, SearchDish } from './spotSearch';
import { buildSearchIndex, matchesSearch, needsFuzzy, normalizeForSearch, parseQuery, searchSpellings } from './spotSearch';

export interface SearchCompletion {
  label: string;
  kind: 'street' | 'district' | 'dish' | 'term';
  discoverCount?: number;
}

/** Built on first use. Each completion points to spots that can actually supply it. */
export function buildCompletions<T extends SearchDish>(
  restaurants: SearchSpot[], mustEats: T[], index = buildSearchIndex(restaurants, mustEats)
) {
  const entries = new Map<string, SearchCompletion & { forms: string[]; spots: Set<string> }>();
  function add(label: string | undefined, kind: SearchCompletion['kind'], spotId: string) {
    if (!label?.trim()) return;
    const forms = searchSpellings(label.trim());
    const key = (kind === 'dish' ? 'term' : kind) + ':' + forms[0];
    const entry = entries.get(key);
    if (entry) {
      entry.spots.add(spotId);
      if (forms.length > entry.forms.length) entry.forms = forms;
      if (kind === 'dish') Object.assign(entry, { kind, label });
    } else {
      entries.set(key, { label: label.trim(), kind, forms, spots: new Set([spotId]) });
    }
  }
  for (const r of restaurants) {
    add(streetName(r.address), 'street', r._id);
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
    const rank = (word: string) => word === typed ? 0 : word.startsWith(typed) ? 1 :
      word.includes(' ' + typed) ? 2 : 3;
    for (const entry of entries.values()) {
      const score = entry.forms.length === 1 ? rank(entry.forms[0]) : Math.min(...entry.forms.map(rank));
      if (score === 3) continue;
      if (!Array.from(entry.spots).some(id => eligible.has(id))) continue;
      matches.push({ label: entry.label, kind: entry.kind, score });
    }
    matches.sort((a, b) => a.score - b.score ||
      a.label.length - b.label.length || a.label.localeCompare(b.label, 'de'));
    // Schreibweisen und Übersetzungen teilen sich einen Platz im Menü.
    const bestTerm = matches.find(entry => entry.kind === 'term');
    const food = matches.some(entry => entry.score === 0 && (entry.kind === 'term' || entry.kind === 'dish'));
    const choices: SearchCompletion[] = matches.filter(entry => {
      if (entry.kind === 'term') return entry === bestTerm;
      if (entry.kind === 'street' && food) return entry.score === 0;
      return true;
    }).slice(0, 5);
    // Count the completed search, including names and descriptions that
    // match without the editorial keyword. Only the leading food gets a headline.
    const first = choices[0];
    if (first?.kind === 'term' || first?.kind === 'dish') {
      if (first.label.toLowerCase() === query.trim().toLowerCase()) first.label = query.trim();
      const words = parseQuery(first.label, index);
      const fuzzy = needsFuzzy(index, words);
      let count = 0;
      for (const id of eligible) {
        const entry = index.get(id);
        if (entry && matchesSearch(entry, words, fuzzy)) count++;
      }
      if (count > 1) first.discoverCount = count;
    }
    return choices;
  };
}

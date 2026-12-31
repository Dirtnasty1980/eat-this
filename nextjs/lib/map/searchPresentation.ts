import { normalizeForSearch, searchName } from './spotSearch';
import type { MapRestaurant } from '@/lib/types';
import type { DetailOrigin } from './phoneSheetSnaps';
import type { SearchCompletion } from './searchCompletions';
import type { SearchAlternatives, SearchSpot } from './spotSearch';
import { localizedCuisine } from '@/lib/cuisineLabels';

const kinds = {
  de: { street: 'Straße', district: 'Bezirk / Kiez', dish: 'Gericht', term: 'Suchbegriff' },
  en: { street: 'Street', district: 'District / neighbourhood', dish: 'Dish', term: 'Search term' },
};

export function completionMeta({ kind, discoverCount }: SearchCompletion, locale: 'de' | 'en') {
  if (!discoverCount) return kinds[locale][kind];
  return locale === 'de' ? `Alle ${discoverCount} Spots entdecken` : `Explore all ${discoverCount} spots`;
}

export function filterOptionName(label: string, count: number) {
  return `${label} ${count} ${count === 1 ? 'Spot' : 'Spots'}`;
}

export function detailCloseLabel(origin: DetailOrigin, locale: string) {
  return locale === 'en'
    ? 'Close details and return to ' + { map: 'map', list: 'list', search: 'search' }[origin]
    : 'Details schließen und zurück zur ' + { map: 'Karte', list: 'Liste', search: 'Suche' }[origin];
}

export function searchCountLabel(count: number, locale: 'de' | 'en') {
  if (!count) return '';
  if (locale === 'de') return `${count} Treffer`;
  return `${count} ${count === 1 ? 'result' : 'results'}`;
}

export function spotMeta(spot: SearchSpot & Pick<MapRestaurant, 'categoryTips'>, locale: 'de' | 'en', query: string) {
  const district = spot.bezirk?.name ?? spot.district;
  const cuisine = spot.cuisineType && localizedCuisine(spot.cuisineType, locale);
  const words = ' ' + normalizeForSearch(query).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  const category = spot.categories?.find(c => [c.name, c.nameEn].some(name =>
    name && words.includes(' ' + normalizeForSearch(name) + ' ')
  ));
  let reason = category && (locale === 'en' ? category.nameEn : category.name);
  // Only public editorial copy can qualify a category. Covered dishes stay private.
  if (category?.slug === 'pizza') {
    const tip = spot.categoryTips?.find(t => t.slug === category.slug);
    if (/römische Pizza/i.test(tip?.de ?? '')) reason = locale === 'en' ? 'Roman pizza' : 'Römische Pizza';
    else if (tip?.eveningWindow) reason = locale === 'en' ? 'Evening pizza window' : 'Pizzafenster am Abend';
    else reason = 'Pizza';
  }
  return [district, reason || cuisine].filter(Boolean).join(' · ');
}

// Tastatur und Anzeige folgen derselben Reihenfolge, auch vor der Hydrierung.
export function suggestionRows<T extends SearchSpot>(query: string, spots: T[], terms: SearchCompletion[]) {
  const typed = query.trim().toLowerCase();
  const exact: { spot: T; name: string }[] = [];
  const others: typeof exact = [];
  for (const spot of spots) {
    const { name, exact: matches } = searchName(spot, typed);
    (matches ? exact : others).push({ spot, name });
  }
  const primary = terms.find(term => term.discoverCount || term.kind !== 'term');
  const remaining = terms.filter(term => term !== primary);
  const spotCount = Math.max(0, 2 - exact.length);
  return [
    ...exact,
    ...(primary ? [primary] : []),
    ...others.slice(0, spotCount),
    ...remaining,
    ...others.slice(spotCount),
  ];
}

export function moveSuggestion(event: KeyboardEvent, group: HTMLElement, input: HTMLInputElement) {
  if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
  const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('[data-map-search-suggestions] button'));
  if (!buttons.length) return;
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0 && event.target !== input) return;
  event.preventDefault();
  const next = index < 0
    ? (event.key === 'ArrowDown' ? 0 : buttons.length - 1)
    : index + (event.key === 'ArrowDown' ? 1 : -1);
  (buttons[next] ?? input).focus({ preventScroll: true });
  buttons[next]?.scrollIntoView({ block: 'nearest', container: 'nearest' } as ScrollIntoViewOptions);
}

export function alternativeLabel(kind: SearchAlternatives<unknown>['kind'], locale: 'de' | 'en') {
  const labels = {
    related: ['Ähnliche Spots', 'Similar spots'],
    discover: ['Zum Entdecken', 'Discover more'],
    outside: ['Treffer außerhalb deiner Filter', 'Matches outside your filters'],
    relatedOutside: ['Ähnliche Spots außerhalb deiner Filter', 'Similar spots outside your filters'],
    discoverOutside: ['Zum Entdecken außerhalb deiner Filter', 'Discover more outside your filters'],
  };
  return labels[kind][locale === 'de' ? 0 : 1];
}

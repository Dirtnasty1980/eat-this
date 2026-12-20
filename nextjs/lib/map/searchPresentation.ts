import type { SearchCompletion } from './searchCompletions';
import type { SearchSpot } from './spotSearch';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { spotNameWithoutDistrict } from '@/lib/home/spotNameWithoutDistrict';

export const kinds = {
  de: { street: 'Straße', district: 'Bezirk / Kiez', dish: 'Gericht', term: 'Suchbegriff' },
  en: { street: 'Street', district: 'District / neighbourhood', dish: 'Dish', term: 'Search term' },
};

export function spotMeta(spot: SearchSpot, locale: 'de' | 'en') {
  const district = spot.bezirk?.name ?? spot.district;
  const cuisine = spot.cuisineType && localizedCuisine(spot.cuisineType, locale);
  return [district, cuisine].filter(Boolean).join(' · ');
}

// An exact name comes before editorial terms, in both keyboard and visual order.
export function suggestionRows<T extends SearchSpot>(query: string, spots: T[], terms: SearchCompletion[]) {
  const typed = query.trim().toLowerCase();
  const exact: { spot: T; name: string }[] = [];
  const others: typeof exact = [];
  for (const spot of spots) {
    const name = spotNameWithoutDistrict(spot.name, spot.district ?? spot.bezirk?.name);
    const matches = name.toLowerCase() === typed || spot.name.toLowerCase() === typed;
    (matches ? exact : others).push({ spot, name });
  }
  return [...exact, ...terms, ...others];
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

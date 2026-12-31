import { searchCountLabel } from './searchPresentation';
import type { FilterDimension } from './useMapFilters';

type Chip = FilterDimension | 'open';
export type FilterRecovery = { chip: Chip; count: number; remove: () => void };

/** Only offer a change that restores matches. Keep the area and category
 * when relaxing the price or opening hours gives just as many results. */
export function bestRecovery(countWithout: (chip: Chip) => number, clear: (chip: Chip) => void) {
  let best: FilterRecovery | undefined;
  for (const chip of ['price', 'open', 'bezirk', 'category'] as const) {
    const count = countWithout(chip);
    if (count > (best?.count ?? 0)) best = { chip, count, remove: () => clear(chip) };
  }
  return best;
}

const labels = {
  de: {
    price: ['ohne Preisfilter', 'Preisfilter entfernen'],
    open: ['ohne „Geöffnet“', '„Geöffnet“ ausschalten'],
    bezirk: ['in anderen Bezirken', 'Bezirk entfernen'],
    category: ['ohne Kategorie', 'Kategorie entfernen'],
  },
  en: {
    price: ['without the price filter', 'Remove price filter'],
    open: ['without “Open now”', 'Turn off “Open now”'],
    bezirk: ['in other districts', 'Remove district'],
    category: ['without the category filter', 'Remove category'],
  },
};

export function recoveryLabels({ chip, count }: FilterRecovery, locale: 'de' | 'en') {
  const [suffix, action] = labels[locale][chip];
  return { title: `${searchCountLabel(count, locale)} ${suffix}`, action };
}

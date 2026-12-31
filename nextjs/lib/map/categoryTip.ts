import type { MapRestaurant } from '@/lib/types';

// Keep only short, complete editorial tips which explain a category the
// restaurant name and cuisine don't already mention. No dish data is needed.
export function categoryTips(spot: Pick<MapRestaurant, 'categories' | 'name' | 'cuisineType' | 'tip' | 'tipEn' | 'searchText'>) {
  const visible = (spot.name + ' ' + (spot.cuisineType ?? '')).toLowerCase();
  const tips: NonNullable<MapRestaurant['categoryTips']> = [];
  for (const { slug, name, nameEn } of spot.categories ?? []) {
    const match = (text: string | undefined, label: string) => {
      const word = label?.trim().toLowerCase();
      const line = text?.trim();
      if (!word || visible.includes(word) || !line || line.length > 95) return;
      if (line.toLowerCase().includes(word)) return line;
    };
    const de = match(spot.tip, name);
    const en = match(spot.tipEn, nameEn || name);
    // Require both an explicit service description and the matching public tip.
    const eveningWindow = slug === 'pizza' && /abends (?:ein )?Pizzafenster/i.test(spot.searchText ?? '')
      && /Pizza aus dem Fenster im Hof/i.test(de ?? '');
    if (de || en) tips.push({ slug, de, en, ...(eveningWindow && { eveningWindow: true }) });
  }
  return tips.length ? tips : null;
}

export function listTip(spot: Pick<MapRestaurant, 'categoryTips' | 'categories'>, locale: 'de' | 'en', category?: string, query?: string) {
  if (!spot.categoryTips?.length) return;
  const selected = spot.categoryTips.find(tip => tip.slug === category)?.[locale];
  if (selected || !query) return selected;
  const words = ' ' + query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  return spot.categoryTips.find(tip => {
    const cat = spot.categories?.find(c => c.slug === tip.slug);
    return tip[locale] && [cat?.name, cat?.nameEn].some(name => name && words.includes(' ' + name.toLowerCase() + ' '));
  })?.[locale];
}

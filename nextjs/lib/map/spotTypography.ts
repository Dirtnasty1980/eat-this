import type { MapRestaurant } from '@/lib/types';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { formatMapPriceLabel } from '@/app/components/map/restaurantDetail.helpers';

type Facts = Pick<MapRestaurant, 'district' | 'bezirk' | 'cuisineType' | 'priceRange'>;

export function spotFacts(spot: Facts, locale: 'de' | 'en') {
  const de = locale === 'de';
  return [
    { key: 'district', label: de ? 'Bezirk' : 'District', value: spot.bezirk?.name ?? spot.district },
    { key: 'cuisine', label: de ? 'Küche' : 'Cuisine',
      value: spot.cuisineType && localizedCuisine(spot.cuisineType, locale) },
    { key: 'price', label: de ? 'Preis' : 'Price', value: formatMapPriceLabel(spot, locale) },
  ].flatMap(fact => {
    const { value } = fact;
    return value ? [{ ...fact, value, long: width(value) > 6.5 }] : [];
  });
}

// Estimate the width in em before the brand font loads. For long titles
// measure the widest half at a real word boundary, preserving the full name.
function width(text: string) {
  let total = 0;
  for (const char of text.toUpperCase()) {
    if (" I.'’!|".includes(char)) total += 0.3;
    else if ('MW@'.includes(char)) total += 0.92;
    else if (char.charCodeAt(0) > 0x2fff) total += 1;
    else total += 0.69;
  }
  return total;
}

export function nameMeasure(name: string) {
  const words = name.trim().split(/\s+/);
  const line = width(name);
  if (line <= 10 || words.length < 2) return Math.max(1, line);
  let balance = line;
  for (let i = 1; i < words.length; i++) {
    balance = Math.min(balance, Math.max(width(words.slice(0, i).join(' ')), width(words.slice(i).join(' '))));
  }
  return balance;
}

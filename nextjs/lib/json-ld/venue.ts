import { localeUrl } from '@/lib/locale-url';

// Sanity führt Küchen und Betriebstypen gemeinsam in cuisineType.
const VENUE_SCHEMA_TYPES: Record<string, string> = {
  Bakery: 'Bakery',
  'Bakery / Café': 'Bakery',
  Bar: 'BarOrPub',
  'Wine Bar': 'BarOrPub',
  Café: 'CafeOrCoffeeShop',
  Coffee: 'CafeOrCoffeeShop',
  'Ice Cream': 'IceCreamShop',
  'German / Fast Food': 'FastFoodRestaurant',
};

// Ein Ort hat in beiden Sprachen dieselbe ID. Der Link führt zur jeweiligen Sprachfassung.
export function venueIdentity(locale: string, slug: string, cuisineType?: string) {
  const path = `/restaurant/${slug}`;
  const cuisine = cuisineType?.trim();
  const type = cuisine && Object.hasOwn(VENUE_SCHEMA_TYPES, cuisine)
    ? VENUE_SCHEMA_TYPES[cuisine]
    : 'Restaurant';
  const servesCuisine = cuisine === 'German / Fast Food'
    ? 'German'
    : type === 'Restaurant' ? cuisine : undefined;

  return {
    '@type': type,
    '@id': `${localeUrl('de', path)}#restaurant`,
    url: localeUrl(locale, path),
    ...(servesCuisine && { servesCuisine }),
  };
}

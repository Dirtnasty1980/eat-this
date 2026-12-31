import type { MapRestaurant } from '@/lib/types';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { haversineDistance } from './distance';
import { visitWindow } from './openingHours';
import { priceBucketOf } from './priceBuckets';

const NEIGHBOURHOOD_METRES = 1500;

function cuisine(spot: MapRestaurant) {
  return localizedCuisine(spot.cuisineType ?? '', 'de').trim().toLowerCase();
}

// Only public names and food labels qualify a recommendation for a dish.
const dishes = [
  { pattern: /\bramen\b/i, de: 'Ramen', en: 'ramen' },
  { pattern: /\bpizz(?:a|eria|en)\b/i, de: 'Pizza', en: 'pizza' },
  { pattern: /\bsushi\b/i, de: 'Sushi', en: 'sushi' },
  { pattern: /\bburgers?\b/i, de: 'Burger', en: 'burgers' },
  { pattern: /\bd(?:ö|oe|o)ner\b/i, de: 'Döner', en: 'döner' },
  { pattern: /\b(?:eis|eisdiele|eiscreme|gelato|ice cream)\b/i, de: 'Eis', en: 'ice cream' },
  { pattern: /\btacos?\b/i, de: 'Tacos', en: 'tacos' },
  { pattern: /\bph[oở](?=\s|$)/i, de: 'Phở', en: 'phở' },
];

function foodLabels(spot: MapRestaurant) {
  return [spot.name, spot.cuisineType, ...(spot.categories ?? []).map(c => c.name)].join(' ');
}

function district(spot: MapRestaurant) {
  return spot.bezirk?.name || spot.district;
}

/** Ähnlichkeit zum ausgewählten Spot, unabhängig vom Standort des Gasts. */
export function relatedSpots(source: MapRestaurant, catalogue: MapRestaurant[],
  candidates?: MapRestaurant[], openAt?: Date | null) {
  const matching = candidates && new Set(candidates.map(r => r._id));
  const narrowed = matching && matching.size < catalogue.length;
  const kind = cuisine(source);
  // A bakery with an evening pizza category is still a bakery at breakfast.
  const dish = dishes.find(d => d.pattern.test(source.name)) ?? dishes.find(d => d.pattern.test(kind));
  const area = district(source);
  const price = priceBucketOf(source);
  const seen = new Set([source._id]);
  const slugs = new Set([source.slug]);
  const ranked = [];
  for (const spot of catalogue) {
    if (!spot.slug || seen.has(spot._id) || slugs.has(spot.slug)) continue;
    const distance = haversineDistance(source.lat, source.lng, spot.lat, spot.lng);
    if (!Number.isFinite(distance)) continue;
    const sameCuisine = kind && cuisine(spot) === kind;
    const specialty = dish?.pattern.test(foodLabels(spot)) ? dish : undefined;
    const sameDistrict = !!area && district(spot) === area;
    const samePrice = price && priceBucketOf(spot) === price;
    const nearby = distance <= NEIGHBOURHOOD_METRES;
    const outsideFilters = !!matching && !matching.has(spot._id);
    if (!specialty && !sameCuisine && !nearby && !(narrowed && sameDistrict && !outsideFilters)) continue;
    seen.add(spot._id);
    slugs.add(spot.slug);
    const score = (sameCuisine ? 5 : 0) + (sameDistrict ? 1 : 0) +
      (samePrice ? 2 : 0) + 3 / (1 + distance / 1000);
    const hours = openAt ? visitWindow(spot, openAt) : undefined;
    const timeMismatch = hours === 'closed' || hours === null;
    const priority = Number(outsideFilters) + 2 * Number(timeMismatch);
    ranked.push({ spot, distance, nearby, score, outsideFilters, hours, priority, specialty, sameCuisine, sameDistrict });
  }
  // A short, precise list beats padding a food headline with unrelated spots.
  const food = ranked.filter(row => row.specialty);
  const scoped = narrowed ? ranked.filter(row => !row.outsideFilters) : [];
  const kitchen = ranked.filter(row => row.sameCuisine);
  const local = ranked.filter(row => row.sameDistrict);
  const choices = food.length ? food
    : scoped.length >= 3 ? scoped
    : kitchen.length ? kitchen
    : local.length ? local : ranked;
  return choices.sort((a, b) =>
    a.priority - b.priority || b.score - a.score || a.spot.slug.localeCompare(b.spot.slug)
  ).slice(0, 3);
}

export function relatedHeading(rows: ReturnType<typeof relatedSpots>, locale: 'de' | 'en') {
  const de = locale === 'de';
  const dish = rows[0]?.specialty;
  if (dish) return (de ? 'Mehr ' : 'More ') + dish[locale];
  if (rows.length && rows.every(row => row.sameDistrict)) {
    return (de ? 'Auch in ' : 'Also in ') + district(rows[0].spot);
  }
  if (rows.every(row => row.nearby)) return de ? 'Auch hier im Kiez' : 'Also nearby';
  return de ? 'Ähnliche Spots' : 'Similar spots';
}

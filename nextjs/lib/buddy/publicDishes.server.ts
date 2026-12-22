import 'server-only';
import { getPublicCards } from '@/lib/map/server-initial-map-data';
import type { Locale } from './types';

export type PublicDishes = Map<string, { dish: string; description: string }[]>;

/** Only the anonymous catalogue, even for signed-in viewers with their own unlocks. */
export async function getPublicDishes(locale: Locale): Promise<PublicDishes> {
  const dishes: PublicDishes = new Map();
  try {
    const { mustEats, revealedMustEatIds } = await getPublicCards();
    const publicIds = new Set(revealedMustEatIds);
    for (const card of mustEats) {
      if (!publicIds.has(card._id) || !card.dish?.trim()) continue;
      const description =
        locale === 'en' ? card.descriptionEn || card.description : card.description;
      if (!description?.trim()) continue;
      const id = card.restaurant._id;
      const items = dishes.get(id) ?? [];
      items.push({ dish: card.dish, description });
      dishes.set(id, items);
    }
    return dishes;
  } catch (error) {
    // Spot searches remain available even if a card revision cannot be read.
    console.warn(
      'Remy public Must Eats unavailable',
      error instanceof Error ? error.name : 'unknown'
    );
    return new Map();
  }
}

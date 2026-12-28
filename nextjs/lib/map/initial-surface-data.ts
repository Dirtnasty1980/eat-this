import { spotNameWithoutDistrict } from '@/lib/home/spotNameWithoutDistrict';
import type { MapMustEat } from '@/lib/types';
import type { InitialMapData } from './server-initial-map-data';
import { mustEatMapHref } from './mustEatMapHref';
import { compareCardNumber } from './cardOrder';

export type InitialMustEatsData = Pick<InitialMapData, 'mustEats' | 'revealedMustEatIds'>;

export interface HomeRecommendation {
  id: string;
  dish: string;
  spot: string;
  mapHref: string;
  description: string;
  image: string;
}

// Links, Mitte, rechts. Nur öffentlich freigegebene Motive dürfen in den Fächer.
const HERO_PICKS = ['mustead-main-10', 'mustead-main-14', 'mustead-main-9'];

export function selectHomeCards(data: InitialMustEatsData, locale: 'de' | 'en'): HomeRecommendation[] {
  const revealed = new Set(data.revealedMustEatIds);
  const seen = new Set<string>();
  const cards: HomeRecommendation[] = [];
  const picks = HERO_PICKS.map(id => data.mustEats.find(card => card._id === id));
  for (const card of [...picks, ...data.mustEats]) {
    if (!card?.dish || !card.image || !revealed.has(card._id) || card.archived) continue;
    const { _id, name, district, slug } = card.restaurant;
    if (!slug || seen.has(_id)) continue;
    seen.add(_id);
    const description = locale === 'de' ? card.description : card.descriptionEn;
    cards.push({
      id: card._id,
      mapHref: mustEatMapHref(card),
      dish: card.dish,
      spot: [spotNameWithoutDistrict(name, district), district].filter(Boolean).join(' · '),
      description: description?.replace(/\s*\|\s*/g, '. ').trim() ?? '',
      image: card.image,
    });
  }
  return cards;
}

/**
 * The public Must-Eats catalog: every must-eat in the deck, in a fixed order,
 * with only the anon face-up set carrying its dish content.
 *
 * Order is the deck order, and within both bands the card number, the figure
 * printed on every card. Face-up first: those are the product shots and belong
 * together; interleaved with the backs they read as a broken checkerboard. The
 * alphabetical spot list under the covered band is sorted where it is rendered
 * (MustEatsGallery).
 */
export function selectMustEatsCatalog(data: InitialMustEatsData): InitialMustEatsData {
  const faceUp = new Set(data.revealedMustEatIds);

  return {
    mustEats: [
      ...data.mustEats.filter((m) => faceUp.has(m._id)).sort(compareCardNumber),
      ...data.mustEats
        .filter((m) => !faceUp.has(m._id))
        .sort(compareCardNumber)
        .map(trimCoveredSpot),
    ],
    revealedMustEatIds: data.revealedMustEatIds,
  };
}

/**
 * Eine verdeckte Karte nennt ihren Spot, mehr nicht.
 *
 * Unter jeder verdeckten Karte steht „Verdeckt" und der Spot; welcher Spot eine
 * Karte hält, zeigt die Map ohnehin. Mitgegeben werden deshalb nur Name, Bezirk
 * (der Bezirk, damit er aus dem Namen fällt) und Slug: Jede Karte der Seite
 * führt auf ihren Spot in der Map (`/map?r=`). Koordinaten, Adresse und Foto
 * bleiben auf dem Server.
 */
function trimCoveredSpot(mustEat: MapMustEat): MapMustEat {
  const { _id, name, slug, district } = mustEat.restaurant;
  return {
    ...mustEat,
    restaurant: { _id, name, slug, lat: 0, lng: 0, ...(district ? { district } : {}) },
  };
}


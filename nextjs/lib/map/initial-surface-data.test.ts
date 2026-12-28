import { describe, expect, it } from 'vitest';
import type { MapMustEat } from '@/lib/types';
import type { InitialMapData } from './server-initial-map-data';
import { selectHomeCards, selectMustEatsCatalog } from './initial-surface-data';

/** Nine must-eats, each at its own restaurant unless `restaurantId` says so. */
function mapData(): InitialMapData {
  const mustEats = Array.from({ length: 9 }, (_, index) => ({
    _id: `must-eat-${index + 1}`,
    dish: 'Sabich', image: '/card.webp', description: 'Ei', descriptionEn: 'Egg',
    restaurant: { _id: `restaurant-${index + 1}`, name: `Spot ${index + 1}`, slug: `spot-${index + 1}` },
  })) as MapMustEat[];

  return {
    restaurants: [],
    mustEats,
    categories: [],
    totalCount: 42,
    revealedMustEatIds: [
      'must-eat-1',
      'must-eat-2',
      'must-eat-3',
      'must-eat-4',
      'must-eat-5',
      'must-eat-6',
      'must-eat-8',
    ],
  };
}

describe('initial surface data selectors', () => {
  it('selects only complete public recommendations from distinct open restaurants', () => {
    const data = mapData();
    data.mustEats[0].restaurant = data.mustEats[1].restaurant;
    data.mustEats[2].image = undefined;
    data.mustEats[3].archived = true;
    data.mustEats[4].dish = undefined;
    const cards = selectHomeCards(data, 'de');
    expect(cards.map(card => card.id)).toEqual(['must-eat-1', 'must-eat-6', 'must-eat-8']);
    expect(cards[0]).toMatchObject({ description: 'Ei', mapHref: '/map?r=spot-2' });
    data.mustEats[0].restaurant.slug = '';
    expect(selectHomeCards(data, 'de').map(card => card.id)).toEqual(['must-eat-6', 'must-eat-8']);
    expect(selectHomeCards({ ...data, revealedMustEatIds: [] }, 'de')).toEqual([]);
  });

  it('checks editorial picks against the public set and localises the caption', () => {
    const data = mapData();
    data.mustEats[5]._id = 'mustead-main-14';
    data.mustEats[6]._id = 'mustead-main-10';
    data.revealedMustEatIds.push('mustead-main-14');
    const spot = data.mustEats[5].restaurant;
    spot.name = 'Beispiel Mitte';
    spot.district = 'Mitte';
    const cards = selectHomeCards(data, 'en');
    expect(cards).toHaveLength(7);
    expect(cards[0]).toMatchObject({ id: 'mustead-main-14', spot: 'Beispiel · Mitte', description: 'Egg' });
    expect(cards.map(card => card.id)).not.toContain('mustead-main-10');
  });

  it('keeps only catalog fields for the Must-Eats page', () => {
    const data = mapData();

    expect(selectMustEatsCatalog(data).revealedMustEatIds).toBe(data.revealedMustEatIds);
    expect(Object.keys(selectMustEatsCatalog(data)).sort()).toEqual([
      'mustEats',
      'revealedMustEatIds',
    ]);
  });

  /* Unter einer verdeckten Karte steht ihr Spot, aber nur sein Name und Bezirk.
     Was im RSC-Payload steht, steht im Quelltext: Adresse und Foto bleiben
     deshalb auf dem Server. Die aufgedeckte Karte behält alles, sie zeigt ihren
     Spot ja ohnehin. */
  it('leaves a covered card only the name and district of its spot', () => {
    const data = mapData();
    data.revealedMustEatIds = ['must-eat-1'];
    const catalog = data.mustEats.map((m) => ({
      ...m,
      restaurant: {
        ...m.restaurant,
        district: 'Mitte',
        address: 'Testallee 1',
        photo: 'https://cdn/x.png',
      },
    }));

    const selected = selectMustEatsCatalog({ ...data, mustEats: catalog });

    expect(selected.mustEats[0].restaurant.name).toBe('Spot 1');
    expect(selected.mustEats[0].restaurant.address).toBe('Testallee 1');

    const covered = selected.mustEats[1].restaurant;
    expect(covered.name).toBe('Spot 2');
    expect(covered.district).toBe('Mitte');
    // Der Slug reist mit: die Karte verlinkt ihren Spot auf der Map.
    expect(covered.slug).toBe(data.mustEats[1].restaurant.slug);
    expect(covered.lat).toBe(0);
    expect(covered.address).toBeUndefined();
    expect(covered.photo).toBeUndefined();
    // Die id bleibt — sie ist undurchsichtig und trägt das Raster.
    expect(covered._id).toBe('restaurant-2');
  });

  it('orders face-up cards first, then the covered ones — both by card number', () => {
    const data = mapData();
    data.revealedMustEatIds = ['must-eat-3', 'must-eat-1'];
    // `order` runs opposite to both the id and the spot name, so a pass here
    // can only come from reading the card number.
    const catalog = data.mustEats.map((m, index) => ({
      ...m,
      order: 100 - index,
      restaurant: { ...m.restaurant, name: `Spot ${'ihgfedcba'[index]}` },
    }));

    const selected = selectMustEatsCatalog({ ...data, mustEats: catalog });
    const ids = selected.mustEats.map(({ _id }) => _id);

    // Face-up first, by card number (must-eat-3 has the lower `order`).
    expect(ids.slice(0, 2)).toEqual(['must-eat-3', 'must-eat-1']);
    // Then the covered ones, also by card number: highest index = lowest
    // `order`, counting back and skipping the two face-up ones.
    expect(ids.slice(2)).toEqual([
      'must-eat-9',
      'must-eat-8',
      'must-eat-7',
      'must-eat-6',
      'must-eat-5',
      'must-eat-4',
      'must-eat-2',
    ]);
  });

  it('puts a covered card without an order at the end of its band', () => {
    const data = mapData();
    data.revealedMustEatIds = [];
    const catalog = data.mustEats.slice(0, 3).map((m, index) => ({
      ...m,
      ...(index === 0 ? {} : { order: 3 - index }),
    }));

    const selected = selectMustEatsCatalog({ ...data, mustEats: catalog });

    expect(selected.mustEats.map(({ _id }) => _id)).toEqual([
      'must-eat-3',
      'must-eat-2',
      'must-eat-1',
    ]);
  });
});

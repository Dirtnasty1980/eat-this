import { expect, it } from 'vitest';
import { packMapDocument, unpackMapDocument } from './mapDocument';
import type { InitialMapData } from './server-initial-map-data';

it('restores search terms, public spot fields and independent card projections exactly', () => {
  const spot = { _id: 's', name: 'Café A', slug: 'cafe-a', lat: 52.51, lng: 13.41,
    district: 'Mitte', address: 'A', photo: 'photo' };
  const meta = { _createdAt: '2026-01-01', mustEatCount: 2 };
  const data: InitialMapData = {
    restaurants: [
      { ...spot, ...meta, searchText: ' Café |  | Café | Li|nk ' },
      { ...spot, ...meta, _id: 'b' },
      { ...spot, ...meta, _id: 'c', searchText: 'single' },
    ],
    mustEats: [
      { _id: 'open', restaurant: spot, dish: 'Ramen' },
      { _id: 'covered', restaurant: { ...spot, photo: 'alternate' } },
      { _id: 'archive', archived: true, restaurant: { ...spot, _id: 'closed' } },
      { _id: 'short', restaurant: { _id: 's', name: spot.name, slug: spot.slug, lat: spot.lat, lng: spot.lng } },
    ],
    categories: [], totalCount: 3, revealedMustEatIds: ['open'],
  };
  const document = packMapDocument(data);
  expect(document.mustEats[0].restaurant).toBe(0);
  expect(unpackMapDocument(JSON.parse(JSON.stringify(document)))).toStrictEqual(data);
});

it('keeps a common spot projection in order, including empty strings and repeated terms', () => {
  const spot = { _id: 's', _createdAt: '', name: 'S', slug: 's', lat: 52.51, lng: 13.41,
    mustEatCount: 0, searchText: 'S | Pizza' };
  const data = { restaurants: [spot, { ...spot, _id: 't', slug: 't', searchText: 'T | Pizza' }],
    mustEats: [], categories: [], totalCount: 2, revealedMustEatIds: [] };
  const document = packMapDocument(data);
  expect(Array.isArray(document.restaurants)).toBe(false);
  expect(unpackMapDocument(JSON.parse(JSON.stringify(document)))).toStrictEqual(data);
});

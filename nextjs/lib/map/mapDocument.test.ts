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
  expect(Array.isArray(document.spots)).toBe(false);
  expect(unpackMapDocument(JSON.parse(JSON.stringify(document)))).toStrictEqual(data);
});

it.each([0, 2])('keeps columns with a calendar first appearing at row %i', index => {
  const spot = { _id: 's', _createdAt: '', name: 'S', slug: 's', lat: 52.51, lng: 13.41,
    mustEatCount: 0, searchText: 'S | Pizza' };
  const restaurants: InitialMapData['restaurants'] = Array.from({ length: 6 }, (_, i) =>
    ({ ...spot, _id: String(i) }));
  restaurants[index].specialOpeningHours = [
    { from: '2026-12-24', hours: '12:00–14:00, 17:30–20:00' },
    { from: '2026-12-25', through: '2026-12-27', hours: 'closed' },
  ];
  restaurants[4].specialOpeningHours = [];
  restaurants[5].specialOpeningHours = null;
  const data = { restaurants, mustEats: [], categories: [], totalCount: 6, revealedMustEatIds: [] };
  const document = packMapDocument(data);
  expect(Array.isArray(document.spots)).toBe(false);
  expect(unpackMapDocument(JSON.parse(JSON.stringify(document)))).toStrictEqual(data);
});

it('sends shared neighbourhoods once and restores them in spot order', () => {
  const restaurants = Array.from({ length: 6 }, (_, index) => ({
    _id: String(index), _createdAt: '', name: 'S', slug: String(index), lat: 52.51, lng: 13.41,
    mustEatCount: 0, district: index % 2 ? 'Mitte' : 'Wedding',
  }));
  const data = { restaurants, mustEats: [], categories: [], totalCount: 6, revealedMustEatIds: [] };
  const encoded = JSON.stringify(packMapDocument(data));
  expect(encoded.match(/Mitte/g)).toHaveLength(1);
  expect(unpackMapDocument(JSON.parse(encoded))).toStrictEqual(data);
});

it('omits only search text from the opening view, even for a mixed catalogue', () => {
  const spot = { _id: 's', _createdAt: '', name: 'S', slug: 's', lat: 52.51, lng: 13.41, mustEatCount: 0 };
  const second = { ...spot, _id: 't', slug: 't' };
  const data = { restaurants: [{ ...spot, searchText: 'Tortellini' }, second],
    mustEats: [], categories: [], totalCount: 2, revealedMustEatIds: [] };
  const document = packMapDocument(data, { deferredSearch: true });
  expect(Array.isArray(document.spots)).toBe(false);
  expect(JSON.stringify(document)).not.toContain('Tortellini');
  expect(unpackMapDocument(document)).toStrictEqual({ ...data, restaurants: [spot, second] });
  expect(unpackMapDocument(packMapDocument(data))).toStrictEqual(data);
});

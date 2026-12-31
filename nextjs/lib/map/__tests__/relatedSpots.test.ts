import { expect, it } from 'vitest';
import type { MapRestaurant } from '@/lib/types';
import { relatedHeading, relatedSpots } from '../relatedSpots';

function spot(slug: string, lat: number, cuisineType = 'Italian', min = 20): MapRestaurant {
  return { slug, _id: slug, name: slug, lat, lng: 13.41, cuisineType,
    _createdAt: '', priceRange: { min, currency: 'EUR' }, mustEatCount: 0 };
}

it('ranks by cuisine, price and distance, excluding the source and duplicate spots', () => {
  const origin = spot('first', 52.51);
  const near = spot('near', 52.511);
  const far = spot('far', 52.59);
  const pricey = spot('pricey', 52.59, 'Italian', 100);
  const other = spot('nearby', 52.515, 'Thai');
  const catalogue = [origin, other, pricey, far, near, { ...near, _id: 'alias' }];
  const rows = relatedSpots(origin, catalogue);
  expect(rows.map(row => row.spot.slug)).toEqual(['near', 'far', 'pricey']);
  expect(rows.map(row => row.nearby)).toEqual([true, false, false]);
  expect(relatedSpots(origin, [origin, spot('unrelated', 52.6, 'Mexican', 50)])).toEqual([]);
});

it('prefers matching and open spots over closer ones and reports each deviation', () => {
  const origin = spot('first', 52.51);
  const closed = { ...spot('closed', 52.511), openingHours: [{ days: 'Thu', hours: '08:00–15:00' }] };
  const outside = { ...spot('outside', 52.512), openingHours: [{ days: 'Thu', hours: '17:00–22:00' }] };
  const match = { ...outside, ...spot('match', 52.59) };
  const results = relatedSpots(origin, [closed, outside, match], [match, closed], new Date(2026, 11, 31, 19));
  expect(results.map(r => [r.spot.slug, r.outsideFilters, r.hours])).toEqual([
    ['match', false, '17:00 – 22:00'], ['outside', true, '17:00 – 22:00'], ['closed', false, 'closed'],
  ]);
});

it('keeps a dish headline specific even with generic categories and price matches nearby', () => {
  const origin = { ...spot('Fukagawa Ramen', 52.51, 'Japanese'), district: 'Kreuzberg' };
  const ramen = spot('Noodles', 52.58, 'Ramen');
  const nearby = { ...spot('Pizza', 52.512), district: 'Kreuzberg' };
  const rows = relatedSpots(origin, [nearby, ramen, spot('Sushi', 52.513, 'Japanese')]);
  expect(rows.map(r => r.spot)).toEqual([ramen]);
  expect(relatedHeading(rows, 'de')).toBe('Mehr Ramen');
  expect(relatedHeading(rows, 'en')).toBe('More ramen');
  expect(relatedHeading(relatedSpots(origin, [nearby]), 'de')).toBe('Auch in Kreuzberg');
});

it('keeps the filtered breakfast selection when the bakery also serves pizza', () => {
  const origin = { ...spot('Bäckerei', 52.51, 'Bakery'), district: 'Neukölln',
    categories: [{ slug: 'pizza', name: 'Pizza' }, { slug: 'breakfast', name: 'Frühstück' }] };
  const brunch = ['A', 'B', 'C'].map(name => ({ ...spot(name, 52.512, 'Cafe'), district: 'Neukölln' }));
  const rows = relatedSpots(origin, [origin, ...brunch, spot('Pizza', 52.511)], brunch);
  expect(rows.map(r => r.spot)).toEqual(brunch);
  expect(relatedHeading(rows, 'de')).toBe('Auch in Neukölln');
});

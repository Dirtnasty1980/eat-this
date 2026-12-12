import { expect, it } from 'vitest';
import { buildCompletions } from '../searchCompletions';
import type { MapRestaurant } from '@/lib/types';

const spots = [
  { _id: 'a', name: 'A', address: 'Torstraße 18–20, 10119 Berlin', district: 'Mitte', searchText: 'pizza | margherita' },
  { _id: 'b', name: 'B', address: 'Torstr. 2a', district: 'Kreuzberg', searchText: 'new spot with free description' },
] as MapRestaurant[];

it('completes street names, districts, dishes and indexed terms only for eligible spots', () => {
  const complete = buildCompletions(spots, [{
    _id: 'card', restaurant: { _id: 'a', name: 'A', slug: 'a', lat: 0, lng: 0 }, dish: 'Pizza Margherita',
  }]);
  const all = new Set(['a', 'b']);
  expect(complete('torstrasse', all)).toMatchObject([{ kind: 'street', label: 'Torstraße' }]);
  expect(complete('kreu', all)).toMatchObject([{ kind: 'district', label: 'Kreuzberg' }]);
  expect(complete('piz', all)).toMatchObject([
    { kind: 'term', label: 'pizza' }, { kind: 'dish', label: 'Pizza Margherita' },
  ]);
  expect(complete('piz', new Set(['b']))).toEqual([]);
  expect(complete('new', all)).toEqual([]);
});

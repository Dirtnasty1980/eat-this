import { expect, it } from 'vitest';
import { buildCompletions } from '../searchCompletions';
import type { MapRestaurant } from '@/lib/types';

const spots = [
  { _id: 'a', name: 'A', address: 'Torstraße 18–20, 10119 Berlin', district: 'Mitte', searchText: 'pizza | margherita' },
  { _id: 'b', name: 'B', address: 'Torstr. 2a', district: 'Kreuzberg', searchText: 'new spot with free description' },
] as MapRestaurant[];

it('unterscheidet echte Buchstabenfolgen von ausgeschriebenen Umlauten', () => {
  const complete = buildCompletions([{
    ...spots[0], district: 'Neukölln', searchText: 'arabic | art | döner | frühstück | bäckerei',
  }], []);
  const labels = (query: string) => complete(query, new Set(['a'])).map(item => item.label);
  expect(labels('AERA')).toEqual([]);
  expect(labels('AER')).toEqual([]);
  expect(labels('ara')).toEqual(['arabic']);
  expect(labels('doener')).toEqual(['döner']);
  expect(labels('fruehstueck')).toEqual(['frühstück']);
  expect(labels('baeck')).toEqual(['bäckerei']);
  expect(labels('neukoelln')).toEqual(['Neukölln']);
});

it('zeigt zur genauen Essenssuche keine zufällig gleich beginnende Straße', () => {
  const complete = buildCompletions([
    { ...spots[0], address: 'Eisenbahnstraße 12', searchText: 'eis | ice cream' },
  ], []);
  const ids = new Set(['a']);
  expect(complete('Eis', ids)).toMatchObject([{ label: 'Eis' }]);
  expect(complete('Eisen', ids)).toMatchObject([{ label: 'Eisenbahnstraße' }]);
});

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

it('keeps one matching keyword without crowding out dishes or losing spelling variants', () => {
  const variants = ['ramen kit', 'ramen-kit', 'ramen ohne suppe', 'ramen without soup'];
  const complete = buildCompletions(
    [{ ...spots[0], searchText: ['ramen', ...variants].join(' | ') }],
    [{ dish: 'Ramen mit Knoblauchbutter', restaurant: { _id: 'a' } }]
  );
  const eligible = new Set(['a']);
  expect(complete('Ramen', eligible)).toMatchObject([
    { kind: 'term', label: 'Ramen' },
    { kind: 'dish', label: 'Ramen mit Knoblauchbutter' },
  ]);
  for (const label of variants) {
    expect(complete(label, eligible)).toMatchObject([{ kind: 'term', label }]);
  }
});

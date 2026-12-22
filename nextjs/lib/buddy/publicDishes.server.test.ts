import { describe, expect, it, vi } from 'vitest';
import { evaluate, parse } from 'groq-js';
import { getPublicDishes } from './publicDishes.server';
import { buildSpotsParams, buildSpotsQuery } from './retrieval';

vi.mock('server-only', () => ({}));
const catalogue = vi.hoisted(() => vi.fn());
vi.mock('@/lib/map/server-initial-map-data', () => ({ getPublicCards: catalogue }));

const restaurant = { _id: 'basta' };
const card = {
  _id: 'open',
  restaurant,
  dish: 'ODB Sandwich',
  description: 'Fleischbällchen',
  descriptionEn: 'Meatballs',
  price: 'private',
  image: 'image',
};

describe('public dishes for Remy', () => {
  it.each([
    ['de', 'Fleischbällchen'],
    ['en', 'Meatballs'],
  ] as const)(
    'uses only public text in %s, even with multiple cards per spot',
    async (locale, description) => {
      catalogue.mockResolvedValueOnce({
        revealedMustEatIds: ['open', 'second', 'empty'],
        mustEats: [
          card,
          { ...card, _id: 'hidden', dish: 'SECRET', revealedForAnon: true },
          { ...card, _id: 'second', dish: 'Soup', description: 'Suppe', descriptionEn: '' },
          { ...card, _id: 'empty', dish: '  ' },
          { ...card, _id: 'other', restaurant: { _id: 'other-spot' } },
        ],
      });
      expect(await getPublicDishes(locale)).toEqual(
        new Map([
          [
            'basta',
            [
              { dish: 'ODB Sandwich', description },
              { dish: 'Soup', description: 'Suppe' },
            ],
          ],
        ])
      );
    }
  );

  it('fails closed if the catalogue cannot be loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      catalogue.mockRejectedValueOnce(new Error('private data'));
      expect((await getPublicDishes('en')).size).toBe(0);
      expect(warn).toHaveBeenCalledWith('Remy public Must Eats unavailable', 'Error');
    } finally {
      warn.mockRestore();
    }
  });

  it('matches a dish even without a text hit, preserving location, price and active status', async () => {
    const row = {
      _type: 'restaurant',
      name: 'Bar Basta',
      slug: { current: 'bar-basta' },
      isOpen: true,
      priceRange: { min: 15 },
      bezirkRef: { _type: 'reference', _ref: 'mitte' },
    };
    const dataset = [
      { _type: 'bezirk', _id: 'mitte', name: 'Mitte' },
      { ...row, _id: 'basta' },
      { ...row, _id: 'closed', isClosed: true },
      { ...row, _id: 'other' },
    ];
    catalogue.mockResolvedValueOnce({
      revealedMustEatIds: ['open', 'closed-card'],
      mustEats: [card, { ...card, _id: 'closed-card', restaurant: { _id: 'closed' } }],
    });
    const publicDishes = await getPublicDishes('de');
    const query = parse(buildSpotsQuery(10));
    async function run(extra: Record<string, string>) {
      const params = buildSpotsParams(
        { cuisine: 'odb-sandwich', vibeQuery: '', publicDishes, ...extra },
        'de'
      );
      return (await evaluate(query, { dataset, params })).get();
    }
    expect(await run({ bezirk: 'Mitte' })).toMatchObject([{ _id: 'basta' }]);
    expect(await run({ bezirk: 'Wedding' })).toEqual([]);
    expect(await run({ priceRange: '€' })).toEqual([]);
    expect(await run({ cuisine: 'SECRET' })).toEqual([]);
  });
});

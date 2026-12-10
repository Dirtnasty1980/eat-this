import { expect, it, vi } from 'vitest';
import { packCoverage } from './coverage.server';

const f = vi.hoisted(() => ({
  ent: vi.fn(), unlocked: vi.fn(), catalog: vi.fn(),
}));
vi.mock('@/lib/map/cached-sanity', () => ({ getCachedMapData: f.catalog }));
vi.mock('@/lib/firebase/admin', () => ({}));
vi.mock('@/lib/firebase/unlockedMustEats.server', () => ({ getUnlockedMustEatIds: f.unlocked }));
vi.mock('@/lib/firebase/entitlements', async (original) => ({
  ...await original<typeof import('@/lib/firebase/entitlements')>(), resolveEntitlements: f.ent,
}));

it('deduplicates public, starter, bonus, category and individually opened cards', async () => {
  const mustEats = Array.from({ length: 15 }, (_, i) => ({
    _id: 'm' + i, restaurant: { _id: 'r' + i }, revealedForAnon: i < 10,
  }));
  const restaurants = mustEats.map(({ restaurant }, i) => ({
    ...restaurant,
    categories: (i <= 10 ? ['lunch', 'fast-food'] : ['pizza']).map((slug) => ({ slug })),
  }));
  f.catalog.mockResolvedValue({ mustEats, restaurants });
  f.ent.mockResolvedValue({
    categorySlugs: new Set(['lunch']), mustEatIds: new Set(['m1', 'm11', 'm12']),
    isAdmin: false, hasAllBerlin: false,
  });
  f.unlocked.mockResolvedValue(new Set(['m12', 'm13']));
  const guest = await packCoverage(null);
  expect(guest['all-berlin']).toEqual({ total: 15, additional: 5 });
  expect(guest['category-fastfood']).toEqual({ total: 11, additional: 1 });
  const counts = await packCoverage({ uid: 'u', identity: {}, email: null, token: 'token', status: 'ok' }, true);
  expect(f.catalog).toHaveBeenLastCalledWith({ forGrant: true });
  expect(counts['category-fastfood']).toEqual({ total: 11, additional: 0 });
  expect(counts['category-pizza']).toEqual({ total: 4, additional: 1 });
  expect(counts['all-berlin']).toEqual({ total: 15, additional: 1 });
});

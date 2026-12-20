import { expect, it, vi } from 'vitest';
import { GET } from '@/app/api/map-search/route';

vi.mock('@/lib/map/cached-sanity', () => ({
  getCachedSpots: async () => ({
    restaurants: [
      { _id: 'a', name: 'Spot', searchText: 'Pasta | Pizza' },
      { _id: 'b', name: 'New' },
    ],
  }),
}));

it('shares only published spot IDs and available search terms', async () => {
  const response = await GET();
  expect(await response.json()).toStrictEqual({ a: 'Pasta | Pizza' });
  expect(response.headers.get('Cache-Control')).toMatch(/^public, max-age=\d+$/);
});

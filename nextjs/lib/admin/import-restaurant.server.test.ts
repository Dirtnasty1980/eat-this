import { expect, it, vi } from 'vitest';
import type { SanityClient } from '@sanity/client';
import { importRestaurant } from './import-restaurant.server';

const runImport = vi.hoisted(() => vi.fn());
vi.mock('@/scripts/import-from-url', () => ({ runImport }));
vi.mock('@/scripts/generate-de-descriptions', () => ({
  fetchPlaceContext: async () => ({}),
  generateRestaurant: async () => ({ description: 'Beschreibung' }),
}));
vi.mock('@/scripts/bootstrap-en-translations', () => ({
  translateRestaurant: async () => ({ descriptionEn: 'Description' }),
}));
vi.mock('@/scripts/generate-seo-fields', () => ({
  generateRestaurantSeo: async () => ({ metaTitle: 'Titel' }),
}));

it('creates only the enriched draft under the original ID, ready for editorial review', async () => {
  const doc = { _id: 'drafts.spot', _type: 'restaurant', name: 'Spot' };
  runImport.mockResolvedValueOnce({ doc, matchedName: 'Spot', categoryNames: [] });
  const create = vi.fn().mockResolvedValue(doc);
  const client = { create } as unknown as SanityClient;
  const url = 'https://maps.app.goo.gl/example';
  await expect(importRestaurant(url, client)).resolves.toEqual({ docId: doc._id, name: doc.name });
  expect(runImport).toHaveBeenCalledWith(url, { sanityClient: client });
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      ...doc,
      description: 'Beschreibung',
      descriptionEn: 'Description',
      seo: expect.objectContaining({ metaTitle: 'Titel' }),
    })
  );
});

it('refuses to create a published document if the upstream ID changes', async () => {
  runImport.mockResolvedValueOnce({ doc: { _id: 'spot' } });
  const create = vi.fn();
  await expect(
    importRestaurant('https://maps.app.goo.gl/example', { create } as unknown as SanityClient)
  ).rejects.toThrow('draft ID');
  expect(create).not.toHaveBeenCalled();
});

import { afterEach, expect, test, vi } from 'vitest';
import { cachedBasemapStyle, loadBasemapStyle } from './basemapStyle';

afterEach(() => vi.unstubAllGlobals());

test('startup and canvas share one style request and keep palettes separate', async () => {
  const style = { sources: { carto: { type: 'vector' } }, layers: [] };
  const fetchStyle = vi.fn().mockResolvedValueOnce(Response.json(style))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json(style));
  vi.stubGlobal('fetch', fetchStyle);
  const opening = loadBasemapStyle('light');
  expect(loadBasemapStyle('light')).toBe(opening);
  const loaded = await opening;
  expect(cachedBasemapStyle('light')).toBe(loaded);
  expect(await loadBasemapStyle('light')).toBe(loaded);
  expect(fetchStyle).toHaveBeenCalledTimes(1);
  expect(cachedBasemapStyle('dark')).toBeUndefined();
  await expect(loadBasemapStyle('dark')).rejects.toThrow('503');
  expect(cachedBasemapStyle('dark')).toBeUndefined();
  await expect(loadBasemapStyle('dark')).resolves.toEqual(style);
  expect(fetchStyle).toHaveBeenCalledTimes(3);
  expect(fetchStyle.mock.calls[2][0]).toContain('/basemap/style-dark.json');
});

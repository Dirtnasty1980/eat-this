import { afterEach, expect, it, vi } from 'vitest';
import { STREET_TEMPLATE, localStreetTile } from './streetTiles';

const origin = 'https://www.eatthisdot.com';
const template = 'https://tiles.openfreemap.org/planet/version/{z}/{x}/{y}.pbf';
const response = () => Response.json({ tiles: [template], minzoom: 0, maxzoom: 14 });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('serves Berlin immediately and shares one pending manifest for remote tiles', async () => {
  const request = Promise.withResolvers<Response>();
  const fetch = vi.fn(() => request.promise);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', fetch);
  const { phoneStreetSource, warmStreetSource, resolveStreetTile } = await import('./streetSource');
  void warmStreetSource();
  expect(phoneStreetSource().tiles).toEqual([STREET_TEMPLATE]);
  const remote = resolveStreetTile('berlin://tiles/12/2203/1343.pbf', origin);
  expect(resolveStreetTile('berlin://tiles/12/2200/1343.pbf', origin))
    .toEqual({ url: origin + localStreetTile(2200, 1343) });
  request.resolve(response());
  await expect(remote).resolves.toEqual({ url: 'https://tiles.openfreemap.org/planet/version/12/2203/1343.pbf' });
  expect(phoneStreetSource().tiles).toEqual([template]);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('retries an unavailable provider without losing packaged streets', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ tiles: ['https://example.net/{x}'] }))
    .mockResolvedValueOnce(response()));
  const { resolveStreetTile } = await import('./streetSource');
  const remote = 'berlin://tiles/11/1098/671.pbf';
  await expect(resolveStreetTile(remote, origin)).rejects.toThrow('Street tiles unavailable');
  expect(resolveStreetTile('berlin://tiles/11/1099/671.pbf', origin))
    .toEqual({ url: origin + localStreetTile(1099, 671) });
  await expect(resolveStreetTile(remote, origin)).resolves.toEqual({
    url: 'https://tiles.openfreemap.org/planet/version/11/1098/671.pbf',
  });
});

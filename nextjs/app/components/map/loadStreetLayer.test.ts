import { afterEach, expect, it, vi } from 'vitest';
import { pendingStreetLayer, warmPhoneFiles, warmPhoneTiles } from './loadStreetLayer';
import { STREET_GLYPHS } from '@/lib/map/streetTiles';
import { phoneArtwork } from '@/lib/map/cityOverview';

vi.mock('./mapWorkerUrl', () => ({ mapWorkerUrl: () => '/worker.mjs' }));
vi.mock('@/lib/theme', () => ({ currentTheme: () => 'dark' }));

afterEach(() => vi.unstubAllGlobals());

it('shares local phone files with navigation and retries a failed request', async () => {
  const request = vi.fn(async (url: string) => new Response(
    url.includes('style-dark') ? JSON.stringify({ layers: [], sources: { carto: {} } }) : ''
  ));
  vi.stubGlobal('fetch', request);
  request.mockRejectedValueOnce(new Error('interrupted'));
  warmPhoneFiles();
  expect(pendingStreetLayer()).toBeUndefined();
  warmPhoneTiles();
  await vi.dynamicImportSettled();

  const files = () => request.mock.calls.map(([url]) => url);
  expect(files().every(url => url.startsWith('/'))).toBe(true);
  expect(files().filter(url => url.endsWith('.mjs'))).toEqual(['/worker.mjs']);
  expect(files().filter(url => url.includes('.pbf.gz'))).toHaveLength(4);
  expect(files()).toContain(STREET_GLYPHS);
  expect(files()).toContain(phoneArtwork('dark'));
  expect(files().some(url => url.includes('style-dark'))).toBe(true);
  request.mockClear();
  warmPhoneFiles();
  expect(files()).toEqual([phoneArtwork('dark')]);
});

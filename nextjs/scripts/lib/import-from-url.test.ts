import type { SanityClient } from '@sanity/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const shortLink = 'https://maps.app.goo.gl/example';
const base = 'https://www.google.com/maps/place/Grill/@52.52,13.39,17z';
const pin = base + '/data=!3m5!1s0x1234:0xabcdef0123456789!8m2!3d52.52!4d13.4';
const wrong = {
  id: 'other-place',
  displayName: { text: 'Anderer Grill' },
  googleMapsUri: 'https://maps.google.com/?cid=12379813738877118346',
};
const target = {
  id: 'linked-place',
  displayName: { text: 'Grill' },
  googleMapsUri: 'https://maps.google.com/?cid=12379813738877118345&g_mp=example',
};

async function preview(url: string, places: (typeof target)[]) {
  vi.stubEnv('GOOGLE_API_KEY', 'test');
  const { runImport } = await import('../import-from-url');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce({ url }).mockResolvedValueOnce(Response.json({ places }))
  );
  const sanityClient = {
    config: () => ({ token: 'test' }),
    fetch: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(0),
  } as unknown as SanityClient;
  return runImport(shortLink, { uploadPhoto: false, sanityClient });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Google Maps restaurant import', () => {
  it('uses the linked venue even when a different business ranks first', async () => {
    const { doc } = await preview(pin, [wrong, target]);
    expect(doc).toMatchObject({ name: 'Grill', googlePlaceId: target.id });
  });

  it('handles encoded separators and skips results without a usable Maps URL', async () => {
    const { doc } = await preview(pin.replace(':0x', '%3A0x'), [
      { ...wrong, googleMapsUri: 'invalid' },
      target,
    ]);
    expect(doc.googlePlaceId).toBe(target.id);
  });

  it('stops when Google omits the linked venue', async () => {
    await expect(preview(pin, [wrong])).rejects.toMatchObject({ name: 'ImportError' });
  });

  it('accepts a text search result for links without a place identifier', async () => {
    const { doc } = await preview(base, [target]);
    expect(doc.googlePlaceId).toBe(target.id);
  });
});

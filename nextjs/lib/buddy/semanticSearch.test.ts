import { afterEach, describe, it, expect, vi } from 'vitest';
import { cosine, embed, VOYAGE_DIM } from './voyage';
import { applySemanticOrder, semanticRank } from './semanticSearch';

vi.mock('./voyage', async (importOriginal) => ({
  ...await importOriginal<typeof import('./voyage')>(),
  embed: vi.fn(),
}));

describe('newly published spots', () => {
  const spot = {
    slug: 'fixture-new-spot', name: 'New Café', cuisineType: 'Bakery', bezirk: 'Mitte',
    shortDescription: 'Fresh bread', tip: 'Sourdough', distanceLabel: '123 m',
  };
  const vector = Array.from({ length: VOYAGE_DIM }, (_, i) => i === 0 ? 1 : 0);

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(embed).mockReset();
  });

  it('ranks missing candidates and batches only public fields once across parallel searches', async () => {
    vi.stubEnv('VOYAGE_API_KEY', 'test');
    vi.mocked(embed).mockImplementation(async (texts) => texts.map(() => vector));
    const spots = [spot, { ...spot, slug: 'fixture-second-spot', name: 'Second Café' }];
    const run = () => semanticRank('bread', 'restaurants', spots);
    const [first, second] = await Promise.all([run(), run()]);
    expect(first?.slice(0, 2).map((s) => s.slug)).toEqual(spots.map((s) => s.slug));
    expect(second).toEqual(first);
    await run();
    const docs = vi.mocked(embed).mock.calls.filter(([, type]) => type === 'document');
    expect(docs).toHaveLength(1);
    expect(docs[0][0]).toEqual([
      'New Café. Bakery. Mitte. Fresh bread. Sourdough',
      'Second Café. Bakery. Mitte. Fresh bread. Sourdough',
    ]);
  });

  it('keeps the existing ranking if backfill fails and retries missing entries', async () => {
    vi.stubEnv('VOYAGE_API_KEY', 'test');
    const run = () => semanticRank('bread', 'restaurants', [{ ...spot, name: 'Retry Café' }]);
    vi.mocked(embed).mockImplementation(async (_, type) => {
      if (type === 'document') throw new Error('offline');
      return [vector];
    });
    const ranked = await run();
    expect(ranked?.length).toBeGreaterThan(0);
    expect(ranked).toEqual(await semanticRank('bread', 'restaurants'));
    expect(ranked?.some((result) => result.slug === spot.slug)).toBe(false);
    vi.mocked(embed).mockResolvedValue([vector]);
    expect((await run())?.[0].slug).toBe(spot.slug);
  });

  it('keeps the valid result of a partially invalid batch', async () => {
    vi.stubEnv('VOYAGE_API_KEY', 'test');
    const spots = [
      { ...spot, name: 'Invalid row' },
      { ...spot, name: 'Valid row', slug: 'fixture-valid-row' },
    ];
    vi.mocked(embed).mockImplementation(async (_, type) =>
      type === 'document' ? [[NaN], vector] : [vector]
    );
    const ranked = await semanticRank('bread', 'restaurants', spots);
    expect(ranked?.[0].slug).toBe('fixture-valid-row');
    expect(ranked?.some((result) => result.slug === spot.slug)).toBe(false);
  });

  it('makes no requests without a key', async () => {
    vi.stubEnv('VOYAGE_API_KEY', '');
    expect(await semanticRank('bread', 'restaurants', [spot])).toBeNull();
    expect(embed).not.toHaveBeenCalled();
  });
});

describe('cosine', () => {
  it('is 1 for identical direction, 0 for orthogonal, -1 for opposite', () => {
    expect(cosine([1, 0], [2, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([1, 0], [-1, 0])).toBeCloseTo(-1);
  });
  it('returns 0 for a zero vector instead of NaN', () => {
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
});

describe('applySemanticOrder', () => {
  const cands = [
    { slug: 'a', name: 'A' },
    { slug: 'b', name: 'B' },
    { slug: 'c', name: 'C' },
  ];

  it('reorders candidates by semantic rank', () => {
    const semantic = [
      { slug: 'c', score: 0.9 },
      { slug: 'a', score: 0.5 },
      { slug: 'b', score: 0.1 },
    ];
    expect(applySemanticOrder(cands, semantic).map((c) => c.slug)).toEqual(['c', 'a', 'b']);
  });

  it('is a no-op when semantic is null (fallback to keyword order)', () => {
    expect(applySemanticOrder(cands, null).map((c) => c.slug)).toEqual(['a', 'b', 'c']);
  });

  it('keeps candidates absent from the index at the end, in original order', () => {
    // Only 'b' is ranked; 'a' and 'c' aren't in the semantic result.
    const semantic = [{ slug: 'b', score: 0.8 }];
    expect(applySemanticOrder(cands, semantic).map((c) => c.slug)).toEqual(['b', 'a', 'c']);
  });

  it('is stable for equally-unranked items', () => {
    const semantic = [{ slug: 'zzz', score: 0.5 }]; // matches none
    expect(applySemanticOrder(cands, semantic).map((c) => c.slug)).toEqual(['a', 'b', 'c']);
  });
});

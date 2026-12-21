import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../sanity', () => ({
  client: { fetch: vi.fn(), config: vi.fn(() => ({ projectId: 'test', dataset: 'production' })) },
}));

vi.mock('@sanity/client', () => ({ createClient: vi.fn() }));
import { createClient } from '@sanity/client';
import { client } from '../sanity';
import { SANITY_REVALIDATE_SECONDS } from '../constants';
import {
  getAllRestaurantSlugs,
  getBezirkBySlug,
  getArticleBySlug,
  getAllArticleSlugs,
  getStaticPage,
  getRestaurantPageData,
} from '../sanity.server';

const mockFetch = vi.mocked(client.fetch);

describe('getAllRestaurantSlugs', () => {
  it('returns flat array of strings', async () => {
    mockFetch.mockResolvedValue([{ slug: 'ramen-place' }, { slug: 'pizza-spot' }] as never);
    expect(await getAllRestaurantSlugs()).toEqual(['ramen-place', 'pizza-spot']);
  });

  it('returns empty array when no results', async () => {
    mockFetch.mockResolvedValue([] as never);
    expect(await getAllRestaurantSlugs()).toEqual([]);
  });
});

describe('getArticleBySlug', () => {
  it('returns article when found', async () => {
    const mock = { _id: 'x1', slug: 'best-ramen', title: 'Best Ramen', date: '2026-01-01' };
    mockFetch.mockResolvedValue(mock as never);
    expect(await getArticleBySlug('best-ramen')).toEqual(mock);
  });

  it('invalidates embedded restaurant data when its source documents change', async () => {
    mockFetch.mockResolvedValue(null as never);
    await getArticleBySlug('best-ramen');
    expect(mockFetch).toHaveBeenLastCalledWith(expect.any(String), { slug: 'best-ramen' }, {
      next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['article:best-ramen', 'news', 'restaurant', 'bezirk', 'mustEat'] },
    });
  });

  it('returns null when not found', async () => {
    mockFetch.mockResolvedValue(null as never);
    expect(await getArticleBySlug('nope')).toBeNull();
  });
});

describe('getAllArticleSlugs', () => {
  it('returns flat array of strings', async () => {
    mockFetch.mockResolvedValue([{ slug: 'article-1' }] as never);
    expect(await getAllArticleSlugs()).toEqual(['article-1']);
  });
});

describe('getStaticPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('requests only the selected slug and locale', async () => {
    const mock = { slug: 'about', title: 'Über uns', body: [] };
    mockFetch.mockResolvedValue(mock as never);

    expect(await getStaticPage('about', 'de')).toEqual(mock);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('$locale == "de"'),
      { slug: 'about', locale: 'de' },
      {
        next: {
          revalidate: SANITY_REVALIDATE_SECONDS,
          tags: ['staticPage:about', 'staticPage'],
        },
      }
    );
  });

  it('returns null when the page does not exist', async () => {
    mockFetch.mockResolvedValue(null as never);
    expect(await getStaticPage('missing', 'en')).toBeNull();
  });
});

describe('getRestaurantPageData', () => {
  beforeEach(() => vi.clearAllMocks());

  const row = {
    _id: 'abc',
    name: 'Ramen Place',
    slug: 'ramen-place',
    mustEats: [{ _id: 'm1', order: 1 }],
    siblingsAfter: [{ _id: 'b1', name: 'B1', slug: 'b1', photo: 'b1.webp', mustEatCount: 2 }],
    siblingsWrap: [
      { _id: 'b2', name: 'B2', slug: 'b2', photo: 'b2.webp', mustEatCount: 1 },
      { _id: 'b3', name: 'B3', slug: 'b3', photo: 'b3.webp', mustEatCount: 1 },
      { _id: 'b4', name: 'B4', slug: 'b4', photo: 'b4.webp', mustEatCount: 1 },
      { _id: 'b5', name: 'B5', slug: 'b5', photo: 'b5.webp', mustEatCount: 1 },
      { _id: 'b6', name: 'B6', slug: 'b6', photo: 'b6.webp', mustEatCount: 1 },
    ],
  };

  it('splits one response into document, Must-Eats and a bounded sibling window', async () => {
    mockFetch.mockResolvedValue(row as never);

    const result = await getRestaurantPageData('ramen-place');

    expect(result?.restaurant).toEqual({ _id: 'abc', name: 'Ramen Place', slug: 'ramen-place' });
    expect(result?.mustEats).toEqual([{ _id: 'm1', order: 1 }]);
    // tail + wrap, gekappt auf drei
    expect(result?.siblings.map((r) => r.slug)).toEqual(['b1', 'b2', 'b3']);
    expect(result?.siblings[0].mustEatCount).toBe(2);
  });

  // Der eigentliche Zweck der Zusammenlegung: bricht dieser Test, kostet jede
  // vorgerenderte Restaurant-Seite wieder drei Anfragen statt einer.
  it('makes exactly one request, carrying the union of the three old tag sets', async () => {
    mockFetch.mockResolvedValue(row as never);

    await getRestaurantPageData('ramen-place');

    expect(mockFetch).toHaveBeenCalledOnce();
    const [query, params, options] = mockFetch.mock.calls[0];
    expect(query).toContain('"mustEats"');
    expect(query).toContain('"articles"');
    expect(query).toContain('"siblingsAfter"');
    expect(query).toContain('"siblingsWrap"');
    expect(params).toEqual({ slug: 'ramen-place', siblingLimit: 5, articleLimit: 1 });
    expect(options).toMatchObject({
      next: {
        revalidate: SANITY_REVALIDATE_SECONDS,
        // `news` gehört dazu: ein neuer Artikel ändert den „Im Magazin"-Block
        // auf jeder darin verlinkten Restaurant-Seite, ohne dass das Restaurant
        // selbst angefasst wird. Es muss der Tag sein, den der Webhook für
        // `newsArticle` feuert (api/revalidate/route.ts).
        tags: ['restaurant:ramen-place', 'restaurant', 'mustEat', 'news', 'restaurant-siblings'],
      },
    });
  });

  // Die Artikel kommen aus derselben Anfrage: ein zweiter Roundtrip pro Seite
  // wäre über alle vorgerenderten Seiten genau das, was die Zusammenlegung
  // vermeidet.
  it('reads the articles from the same request and sorts them by specificity', async () => {
    mockFetch.mockResolvedValue({
      ...row,
      articles: [
        { _id: 'a1', slug: 'kolo-coffee-berlin', title: 'Kolo' },
        { _id: 'a2', slug: 'beste-cafes-berlin', title: 'Cafés' },
      ],
    } as never);

    const result = await getRestaurantPageData('ramen-place');

    expect(mockFetch).toHaveBeenCalledOnce();
    expect(result?.articles.map((a) => a.slug)).toEqual([
      'kolo-coffee-berlin',
      'beste-cafes-berlin',
    ]);
    const [query] = mockFetch.mock.calls[0];
    // Je weniger Spots ein Artikel nennt, desto mehr handelt er von diesem.
    expect(query).toContain(
      'order(count(coalesce(contentDe, content)[defined(restaurantRef)]) asc'
    );
  });

  it('falls back to an empty article list', async () => {
    mockFetch.mockResolvedValue(row as never);
    const result = await getRestaurantPageData('ramen-place');
    expect(result?.articles).toEqual([]);
  });

  it('requires other Must Eat spots for recommendations and both district windows before limiting', async () => {
    mockFetch.mockResolvedValue(row as never);

    await getRestaurantPageData('ramen-place');

    const [query] = mockFetch.mock.calls[0];
    const filter = '_id in *[_type == "mustEat"].restaurantRef._ref';
    expect(query).toContain(`${filter} && slug.current != $slug`);
    for (const key of ['siblingsAfter', 'siblingsWrap']) {
      const beforeLimit = query.split(`"${key}":`)[1].split('[0...$siblingLimit]')[0];
      expect(beforeLimit).toContain(filter);
      expect(beforeLimit).toContain('defined(image.asset->url)');
      expect(beforeLimit).toContain('defined(image.credit) && defined(image.creditUrl)');
      expect(beforeLimit).toContain('slug.current != ^.slug.current');
    }
  });

  it('returns null when the slug does not resolve', async () => {
    mockFetch.mockResolvedValue(null as never);
    expect(await getRestaurantPageData('unknown')).toBeNull();
  });

  it('prefers a specific category and takes the first two distinct spots with photos', async () => {
    const spots = ['one', 'two', 'three', 'four'].map(slug => ({ slug, photo: slug + '.webp' }));
    mockFetch.mockResolvedValue({
      ...row,
      categoryPicks: [
        { slug: 'dinner', spots: [{ slug: 'no-photo' }, ...spots] },
        { slug: 'pizza', spots: [{ slug: 'no-photo' }, spots[0], ...spots] },
      ],
    } as never);
    const page = await getRestaurantPageData('ramen-place');
    expect(page?.recommendation?.slug).toBe('pizza');
    expect(page?.recommendation?.spots.map(spot => spot.slug)).toEqual(['one', 'two']);
  });

  it('fills district slots excluding only visible recommendations', async () => {
    const spots = ['b1', 'one', 'b2', 'two', 'b3'].map(slug => ({ slug, photo: slug + '.webp' }));
    mockFetch.mockResolvedValue({
      ...row,
      categoryPicks: [
        { slug: 'dinner', spots },
        { slug: 'drinks', spots },
      ],
    } as never);
    const page = await getRestaurantPageData(row.slug);
    expect(page?.siblings.map(spot => spot.slug)).toEqual(['b2', 'b3', 'b4']);
  });

  it('skips missing photos in both district windows and fills the three places with other spots', async () => {
    mockFetch.mockResolvedValue({
      ...row,
      siblingsAfter: [{ slug: 'unavailable', photo: null }, ...row.siblingsAfter],
      siblingsWrap: [{ slug: 'missing' }, { slug: 'empty', photo: '' }, ...row.siblingsWrap],
    } as never);
    const page = await getRestaurantPageData(row.slug);
    expect(page?.siblings.map(spot => spot.slug)).toEqual(['b1', 'b2', 'b3']);
  });

  it('shows fewer district spots when all other options have already appeared', async () => {
    mockFetch.mockResolvedValue({
      ...row,
      categoryPicks: [{ slug: 'dinner', spots: [{ slug: 'b1', photo: 'b1.webp' }] }],
      siblingsWrap: [row.siblingsWrap[0], row.siblingsWrap[0]],
    } as never);
    const page = await getRestaurantPageData(row.slug);
    expect(page?.siblings.map(spot => spot.slug)).toEqual(['b2']);
  });

  it('tolerates a document with neither Must-Eats nor siblings', async () => {
    mockFetch.mockResolvedValue({ _id: 'x', name: 'Solo', slug: 'solo' } as never);

    const result = await getRestaurantPageData('solo');

    expect(result?.mustEats).toEqual([]);
    expect(result?.siblings).toEqual([]);
  });
});


it('recovers district metadata after a transient Sanity socket timeout', async () => {
  const retry = vi.fn().mockResolvedValue({ _id: 'mitte', name: 'Mitte' });
  vi.mocked(createClient).mockReturnValue({ fetch: retry } as never);
  mockFetch.mockRejectedValueOnce(Object.assign(new Error('Socket timed out on request to https://cdn.sanity.io'), { code: 'ESOCKETTIMEDOUT' }));
  await expect(getBezirkBySlug('mitte')).resolves.toEqual({ _id: 'mitte', name: 'Mitte' });
  expect(createClient).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0 }));
  expect(retry).toHaveBeenCalledWith(...mockFetch.mock.calls.at(-1)!);
});

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock('@/lib/sanity', () => ({ client: { fetch: mocks.fetch } }));

describe('sitemap entries', () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_ENV;

  beforeEach(() => {
    mocks.fetch.mockReset();
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_ENV = ORIGINAL;
  });

  it('staging: returns empty array without hitting Sanity', async () => {
    process.env.NEXT_PUBLIC_ENV = 'staging';
    vi.resetModules();
    const { sitemapEntries } = await import('@/lib/seo/sitemap-entries');
    const result = await sitemapEntries();
    expect(result).toEqual([]);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('production: includes temporary closures and excludes permanent closures, untranslated duplicates and retired URLs', async () => {
    process.env.NEXT_PUBLIC_ENV = 'production';
    mocks.fetch
      .mockResolvedValueOnce([
        { slug: 'live-spot', descriptionEn: 'English copy' },
        { slug: 'winterpause', descriptionEn: 'Closed for winter' },
        { slug: 'german-only', descriptionEn: '   ' },
        { slug: 'phantom-bar', descriptionEn: 'English copy' },
      ])
      .mockResolvedValueOnce([
        {
          slug: 'nur-deutsch',
          date: '2026-07-13',
          hasEnContent: false,
          hasDeContent: true,
          titleDe: 'Deutsch',
        },
        {
          slug: 'english-only',
          date: '2026-07-14',
          title: 'English',
          hasEnContent: true,
          hasDeContent: false,
        },
        {
          slug: 'blank-title',
          date: '2026-07-14',
          title: '  ',
          titleDe: '  ',
          hasEnContent: true,
          hasDeContent: true,
        },
        {
          slug: 'translated',
          date: '2026-07-14',
          hasEnContent: true,
          hasDeContent: true,
          title: 'English',
          titleDe: 'Deutsch',
        },
      ])
      .mockResolvedValueOnce([{ slug: 'mitte', descriptionEn: 'Mitte in English' }])
      .mockResolvedValueOnce([{ slug: 'pizza' }]);

    vi.resetModules();
    const { sitemapEntries } = await import('@/lib/seo/sitemap-entries');
    const result = await sitemapEntries();

    const urls = result.map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith('/restaurant/live-spot'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/restaurant/phantom-bar'))).toBe(false);
    // The three guides 308 to their category pages (next.config.ts); a redirect
    // in the sitemap would be a mixed signal against /kategorie/*.
    expect(urls.filter((url) => url.includes('/guides/'))).toHaveLength(0);

    const germanOnly = result.find((entry) => entry.url.endsWith('/news/nur-deutsch'));
    const translated = result.find((entry) => entry.url.endsWith('/news/translated'));
    expect(germanOnly?.alternates?.en).toBeUndefined();
    expect(translated?.alternates?.en).toMatch(/\/en\/news\/translated$/);
    expect(urls).toContain('https://www.eatthisdot.com/en/news/translated');
    expect(urls).toContain('https://www.eatthisdot.com/en/restaurant/live-spot');
    expect(urls).toContain('https://www.eatthisdot.com/restaurant/winterpause');
    expect(urls).toContain('https://www.eatthisdot.com/en/restaurant/winterpause');
    expect(urls).toContain('https://www.eatthisdot.com/en/bezirk/mitte');
    expect(urls).toContain('https://www.eatthisdot.com/en/kategorie/pizza');
    expect(urls).toContain('https://www.eatthisdot.com/en');
    expect(urls).not.toContain('https://www.eatthisdot.com/en/news/nur-deutsch');
    expect(urls).not.toContain('https://www.eatthisdot.com/en/restaurant/german-only');
    expect(urls).toContain('https://www.eatthisdot.com/en/news/english-only');
    expect(urls).not.toContain('https://www.eatthisdot.com/news/english-only');
    expect(urls.some((url) => url.includes('blank-title'))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
    for (const entry of result) {
      for (const alternate of Object.values(entry.alternates ?? {})) {
        const sibling = result.find((candidate) => candidate.url === alternate);
        expect(sibling?.alternates).toEqual(entry.alternates);
        expect(sibling?.lastModified).toBe(entry.lastModified);
      }
    }

    expect(mocks.fetch.mock.calls[0]?.[0]).toContain('isOpen != false');
    expect(mocks.fetch.mock.calls[0]?.[0]).not.toContain('isClosed');
    expect(mocks.fetch.mock.calls[2]?.[0]).toContain('isClosed != true');
  });

  it('laesst redaktionell auf noindex gesetzte Dokumente aus der Sitemap', async () => {
    // `seo.noIndex` setzt die Seite auf `noindex,nofollow`. Stuende sie
    // trotzdem in der Sitemap, widersprächen sich zwei Signale — dieselbe
    // Falle wie bei den dauerhaft geschlossenen Spots. Kategorien haben kein
    // seo-Objekt im Schema, deshalb dort kein Filter.
    process.env.NEXT_PUBLIC_ENV = 'production';
    mocks.fetch.mockResolvedValue([]);

    vi.resetModules();
    const { sitemapEntries } = await import('@/lib/seo/sitemap-entries');
    await sitemapEntries();

    const [restaurants, articles, bezirke, categories] = mocks.fetch.mock.calls.map(
      (call) => call[0] as string
    );
    expect(restaurants).toContain('seo.noIndex != true');
    expect(articles).toContain('seo.noIndex != true');
    expect(bezirke).toContain('seo.noIndex != true');
    expect(categories).not.toContain('seo.noIndex');
  });

  it('dates every URL, and lets a newer or revised article beat the template date', async () => {
    process.env.NEXT_PUBLIC_ENV = 'production';
    mocks.fetch
      .mockResolvedValueOnce([
        { slug: 'live-spot', createdAt: '2026-05-10T09:00:00Z' },
        // Created after the template revision — its page cannot predate itself.
        { slug: 'neu', createdAt: '2026-10-05T14:00:00Z' },
      ])
      .mockResolvedValueOnce([
        // Older than the template revision — the template change is what
        // last touched this page, so that date wins.
        {
          slug: 'alt',
          date: '2026-07-13',
          hasEnContent: false,
          hasDeContent: true,
          titleDe: 'Deutsch',
        },
        // Published after it — the page is as old as the article.
        {
          slug: 'frisch',
          date: '2099-01-01',
          hasEnContent: false,
          hasDeContent: true,
          titleDe: 'Deutsch',
        },
        // Revised by the editors — their date is the later change.
        {
          slug: 'ueberarbeitet',
          date: '2026-07-13',
          revised: '2099-02-02',
          hasEnContent: false,
          hasDeContent: true,
          titleDe: 'Deutsch',
        },
      ])
      .mockResolvedValueOnce([{ slug: 'mitte' }])
      .mockResolvedValueOnce([{ slug: 'pizza' }]);

    vi.resetModules();
    const { TEMPLATE_REVISED } = await import('@/lib/constants');
    const { sitemapEntries } = await import('@/lib/seo/sitemap-entries');
    const result = await sitemapEntries();

    // A URL without lastmod is a URL Google has no reason to re-fetch.
    expect(result.filter((entry) => !entry.lastModified)).toEqual([]);

    const lastmod = (suffix: string) =>
      result.find((entry) => entry.url.endsWith(suffix))?.lastModified;
    expect(lastmod('/restaurant/live-spot')).toBe(TEMPLATE_REVISED);
    expect(lastmod('/restaurant/neu')).toBe('2026-10-05T14:00:00Z');
    expect(lastmod('/bezirk/mitte')).toBe(TEMPLATE_REVISED);
    expect(lastmod('/kategorie/pizza')).toBe(TEMPLATE_REVISED);
    expect(lastmod('/news/alt')).toBe(TEMPLATE_REVISED);
    expect(lastmod('/news/frisch')).toBe('2099-01-01');
    expect(lastmod('/news/ueberarbeitet')).toBe('2099-02-02');
  });

  it('keeps the template date a plain past date', async () => {
    vi.resetModules();
    const { TEMPLATE_REVISED } = await import('@/lib/constants');
    // A bare YYYY-MM-DD, never a full timestamp, and never ahead of today —
    // a lastmod in the future is the fastest way to make Google stop
    // believing the field. That it must not be computed from `new Date()`
    // is a rule no assertion can express; it lives in the constant's comment.
    expect(TEMPLATE_REVISED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(TEMPLATE_REVISED <= new Date().toISOString().slice(0, 10)).toBe(true);
  });
});

describe('sitemap.xml serialization', () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_ENV;

  beforeEach(() => {
    mocks.fetch.mockReset();
    process.env.NEXT_PUBLIC_ENV = 'production';
    mocks.fetch
      .mockResolvedValueOnce([{ slug: 'live-spot', descriptionEn: 'English copy' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_ENV = ORIGINAL;
  });

  async function body(): Promise<string> {
    vi.resetModules();
    const { GET } = await import('@/app/sitemap.xml/route');
    return (await GET()).text();
  }

  it('points the browser at the stylesheet before anything else', async () => {
    const xml = await body();
    // Order matters: the XML declaration first, the stylesheet PI before the
    // root element. A browser that meets `<urlset>` first never applies it.
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml.split('\n')[1]).toBe('<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>');
    expect(xml.split('\n')[2]).toContain('<urlset');
  });

  it('serializes an entry with its alternates, indented', async () => {
    const xml = await body();
    const { TEMPLATE_REVISED } = await import('@/lib/constants');
    expect(xml).toContain(
      [
        '  <url>',
        '    <loc>https://www.eatthisdot.com/restaurant/live-spot</loc>',
        '    <xhtml:link rel="alternate" hreflang="de" href="https://www.eatthisdot.com/restaurant/live-spot" />',
        '    <xhtml:link rel="alternate" hreflang="en" href="https://www.eatthisdot.com/en/restaurant/live-spot" />',
        '    <xhtml:link rel="alternate" hreflang="x-default" href="https://www.eatthisdot.com/restaurant/live-spot" />',
        `    <lastmod>${TEMPLATE_REVISED}</lastmod>`,
        '    <changefreq>monthly</changefreq>',
        '    <priority>0.8</priority>',
        '  </url>',
      ].join('\n')
    );
  });

  it('serves XML, and lets the Sanity webhook win over any cache', async () => {
    vi.resetModules();
    const { GET } = await import('@/app/sitemap.xml/route');
    const response = await GET();
    expect(response.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    // An s-maxage here would keep a stale sitemap at the edge for up to a day
    // after /api/revalidate ran revalidatePath('/sitemap.xml').
    expect(response.headers.get('Cache-Control')).not.toContain('s-maxage');
  });
});

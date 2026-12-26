import { readSanity } from '@/lib/sanity-read';
import { localeUrl } from '@/lib/locale-url';
import { routing } from '@/i18n/routing';
import { hasEnContent } from '@/lib/i18n/pickLocale';
import { isStaging } from '@/lib/env';
import { GONE_SLUGS, staticRestaurantRedirect } from '@/lib/seo/legacyRedirects';
import { SANITY_REVALIDATE_SECONDS, TEMPLATE_REVISED } from '@/lib/constants';
import { liveRestaurant, notPermanentlyClosed } from '@/lib/sanity-filters';

type ChangeFrequency = 'daily' | 'weekly' | 'monthly';

/** One `<url>` block. Narrower than Next's `MetadataRoute.Sitemap`: every
 *  entry here carries a `lastModified`, and it is always an ISO string —
 *  app/sitemap.xml/route.ts serializes these fields verbatim. */
export interface SitemapEntry {
  url: string;
  lastModified: string;
  changeFrequency: ChangeFrequency;
  priority: number;
  /** hreflang siblings, keyed by locale (plus `x-default`). Absent for
   *  DE-only pages — see `deOnly()`. */
  alternates?: Record<string, string>;
}

// `/contact`, `/impressum`, `/datenschutz`, `/agb` are marked `noindex,follow`
// in [...slug]/page.tsx; listing them here would send a conflicting signal.
// `''` (root) is the home page, self-canonical, and leads the sitemap. `/map`
// follows it: the two are the only pages that claim the whole city.
const STATIC_PATHS = ['', '/map', '/must-eats', '/news', '/bezirk', '/kategorie', '/about'] as const;

// Inhaltliche Änderungen je Seitentyp. Ein neuer Build allein ändert kein Datum.
export const REVISED = {
  restaurant: '2026-12-25', // weitere Kategorien im Steckbrief
  district: '2026-12-25', // Verzeichnis aller aktiven Spots
  article: '2026-12-24', // Heftvorschauen und Artikelkopf
  category: '2026-12-26', // Suchtexte und Hinweise zu Pausen
  staticPages: '2026-12-26', // Suchtexte der unten aufgeführten Seiten
} as const;

function withAlternates(
  path: string,
  lastModified: string,
  priority = 0.5,
  changeFrequency: ChangeFrequency = 'monthly',
  locales: readonly ('de' | 'en')[] = routing.locales
): SitemapEntry[] {
  // Each translated URL needs its own <loc>, with the same reciprocal
  // hreflang set. x-default aliases DE and must not create a duplicate URL.
  const alternates = {
    ...Object.fromEntries(locales.map((loc) => [loc, localeUrl(loc, path)])),
    'x-default': localeUrl(locales.includes('de') ? 'de' : 'en', path),
  };
  return locales.map((locale) => ({
    url: localeUrl(locale, path),
    lastModified,
    priority,
    changeFrequency,
    alternates,
  }));
}

// DE-only entries: same content has no per-locale variant in Sanity (e.g.
// /restaurant/x renders identical body for /en/restaurant/x), so don't
// declare an EN alternate — that's what makes Google treat the EN URL as
// a duplicate and pick its own canonical.
function deOnly(
  path: string,
  lastModified: string,
  priority = 0.5,
  changeFrequency: ChangeFrequency = 'monthly'
): SitemapEntry {
  return {
    url: localeUrl('de', path),
    lastModified,
    priority,
    changeFrequency,
  };
}

/** The later of two ISO dates. Both start `YYYY-MM-DD`, so a string compare
 *  is the date compare — no Date parsing needed, and none wanted: `new Date()`
 *  has no business anywhere near a `lastmod`. */
function laterOf(a: string, b: string): string {
  return a > b ? a : b;
}

export async function sitemapEntries(): Promise<SitemapEntry[]> {
  if (isStaging) return [];

  const [restaurants, articles, bezirke, categorySlugs] = await Promise.all([
    readSanity<{ slug: string; descriptionEn?: string; createdAt?: string; revised?: string }[]>(
      // katalog-ausnahme: Detailseiten bleiben auch in einer Winterpause indexierbar.
      `*[_type == "restaurant" && defined(slug.current) && !(_id in path("drafts.**")) && ${notPermanentlyClosed()} && seo.noIndex != true] { "slug": slug.current, descriptionEn, "createdAt": _createdAt, revised }`,
      {},
      { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['sitemap-restaurants'] } }
    ),
    readSanity<
      {
        slug: string;
        date?: string;
        revised?: string;
        title?: string;
        titleDe?: string;
        hasDeContent: boolean;
        hasEnContent: boolean;
      }[]
    >(
      `*[_type == "newsArticle" && defined(slug.current) && !(_id in path("drafts.**")) && seo.noIndex != true] { "slug": slug.current, date, revised, title, titleDe, "hasDeContent": count(contentDe) > 0, "hasEnContent": count(content) > 0 }`,
      {},
      { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['sitemap-articles'] } }
    ),
    readSanity<{ slug: string; descriptionEn?: string }[]>(
      // Districts without open spots redirect to /bezirk (bezirk/[slug]/page.tsx) — keep them
      // out of the sitemap too.
      `*[_type == "bezirk" && defined(slug.current) && !(_id in path("drafts.**")) && seo.noIndex != true && count(*[_type == "restaurant" && bezirkRef._ref == ^._id && ${liveRestaurant()}]) > 0] { "slug": slug.current, descriptionEn }`,
      {},
      { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['sitemap-bezirke'] } }
    ),
    readSanity<{ slug: string }[]>(
      // Kein `seo.noIndex` wie oben: das Kategorie-Schema (studio/schemaTypes/
      // category.js) hat kein seo-Objekt. Kommt eins dazu, gehört der Filter
      // auch hierher.
      `*[_type == "category" && defined(slug.current)] { "slug": slug.current }`,
      {},
      {
        next: {
          revalidate: SANITY_REVALIDATE_SECONDS,
          tags: ['sitemap-categories', 'category-list'],
        },
      }
    ),
  ]);

  const staticEntries = STATIC_PATHS.flatMap((p) => {
    const priority =
      p === '' || p === '/map'
        ? 1.0
        : p === '/news' || p === '/bezirk' || p === '/kategorie'
          ? 0.7
          : 0.5;
    const changeFrequency: ChangeFrequency =
      p === '' || p === '/map' ? 'daily' : p === '/news' ? 'weekly' : 'monthly';
    const revised = ['', '/news', '/must-eats', '/about', '/kategorie'].includes(p)
      ? REVISED.staticPages
      : TEMPLATE_REVISED;
    return withAlternates(p, revised, priority, changeFrequency);
  });

  // Restaurants/Bezirke/Kategorien have no per-document date worth trusting:
  // Sanity's `_updatedAt` moves on every batch-script touch, so it would claim
  // a change that never reached the page. They get the template date instead.
  //
  // Except for a spot younger than that date: its page did not exist then.
  // `_createdAt` is the one Sanity date no batch script moves.
  //
  // And except for a spot whose text the editors revised: `revised` is set by
  // hand, like the article field of the same name, only when the description
  // really changed.
  const restaurantEntries = restaurants
    .filter(({ slug }) => !GONE_SLUGS.has(slug) && !staticRestaurantRedirect(slug))
    .flatMap(({ slug, descriptionEn, createdAt, revised }) => {
      const lastModified = [createdAt, revised].reduce<string>(
        (latest, d) => (d ? laterOf(d, latest) : latest),
        REVISED.restaurant
      );
      return hasEnContent({ descriptionEn })
        ? withAlternates(`/restaurant/${slug}`, lastModified, 0.8, 'monthly')
        : deOnly(`/restaurant/${slug}`, lastModified, 0.8, 'monthly');
    });

  // An article's text changed on the day the editors say it did: `revised`,
  // else the day it appeared. Not `_updatedAt`, which moves with every script
  // that touches the document. The template changed under the articles too, so
  // the page changed on whichever came last.
  const articleEntries = articles.flatMap((article) => {
    const { slug, date, revised, title, titleDe, hasDeContent, hasEnContent } = article;
    const locales: ('de' | 'en')[] = [];
    if (titleDe?.trim() && hasDeContent) locales.push('de');
    if (title?.trim() && hasEnContent) locales.push('en');
    // Match the article page's canonical and hreflang gates. An untranslated
    // fallback URL is not an additional indexable page.
    return withAlternates(
      `/news/${slug}`,
      laterOf(revised ?? date ?? REVISED.article, REVISED.article),
      0.7,
      'monthly',
      locales
    );
  });

  const bezirkEntries = bezirke.flatMap(({ slug, descriptionEn }) =>
    hasEnContent({ descriptionEn })
      ? withAlternates(`/bezirk/${slug}`, REVISED.district, 0.7, 'monthly')
      : deOnly(`/bezirk/${slug}`, REVISED.district, 0.7, 'monthly')
  );

  const kategorieEntries = categorySlugs.flatMap(({ slug }) =>
    withAlternates(`/kategorie/${slug}`, REVISED.category, 0.7, 'weekly')
  );

  return [
    ...staticEntries,
    ...restaurantEntries,
    ...articleEntries,
    ...bezirkEntries,
    ...kategorieEntries,
  ];
}

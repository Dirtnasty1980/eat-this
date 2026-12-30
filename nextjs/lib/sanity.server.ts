import { cache } from 'react';
import { readSanity } from './sanity-read';
import { client } from './sanity';
import { SANITY_INTRO_SECONDS, SANITY_REVALIDATE_SECONDS } from './constants';
import {
  restaurantPageQuery,
  allRestaurantSlugsQuery,
  articleBySlugQuery,
  allArticleSlugsQuery,
  allNewsArticlesQuery,
  latestNewsArticlesQuery,
  guideTeaserBySlugQuery,
  staticPageBySlugQuery,
  allBezirkeWithStatsQuery,
  bezirkBySlugQuery,
  restaurantsByBezirkQuery,
  restaurantsByCategoryQuery,
  allCategoriesQuery,
  allCategoriesWithStatsQuery,
  categoryBySlugQuery,
  packContentsQuery,
  mustEatRestaurantSlugQuery,
} from './queries';
import type {
  Restaurant,
  NewsArticle,
  StaticPageDoc,
  BezirkDoc,
  BezirkWithStats,
  RestaurantCard,
  RestaurantRecommendation,
  RestaurantArticleCard,
} from './types';
import type { CoverData } from './magazineCover';
import type { CategoryDef, CategoryWithStats } from './categories';
import type { PackContents, PackContentsIndex } from './pack/packDetail';

export async function getAllRestaurantSlugs(): Promise<string[]> {
  const results = await readSanity<{ slug: string }[]>(
    allRestaurantSlugsQuery,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS } }
  );
  return results.map((r) => r.slug);
}

// Lightweight name+slug+bezirk list for the legacy-slug resolver
// (lib/seo/legacyRedirects.ts).
export async function getAllRestaurantsLite(): Promise<
  { name: string; slug: string; bezirk: string | null }[]
> {
  // katalog-ausnahme: Das ist die Umleitungstabelle, keine Empfehlungsliste.
  // Ein alter Link auf einen inzwischen geschlossenen Laden soll auf dessen
  // Seite zeigen (die sagt, dass er zu hat), nicht ins Leere.
  return readSanity(
    `*[_type == "restaurant" && defined(slug.current) && !(_id in path("drafts.**"))]{ name, "slug": slug.current, "bezirk": bezirkRef->slug.current }`,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['restaurants-lite'] } }
  );
}

export async function getArticleBySlug(slug: string): Promise<NewsArticle | null> {
  return readSanity<NewsArticle | null>(
    articleBySlugQuery,
    { slug },
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: [`article:${slug}`, 'news', 'restaurant', 'bezirk', 'mustEat'] } }
  );
}

export async function getAllArticleSlugs(): Promise<string[]> {
  const results = await readSanity<{ slug: string }[]>(
    allArticleSlugsQuery,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS } }
  );
  return results.map((a) => a.slug);
}

export async function getAllNewsArticles(): Promise<NewsArticle[]> {
  return readSanity<NewsArticle[]>(
    allNewsArticlesQuery,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['news'] } }
  );
}

export async function getStaticPage(
  slug: string,
  locale: 'de' | 'en'
): Promise<StaticPageDoc | null> {
  return readSanity<StaticPageDoc | null>(
    staticPageBySlugQuery,
    { slug, locale },
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: [`staticPage:${slug}`, 'staticPage'] } }
  );
}

// Public teaser references only — never add content fields (dish/photo/price)
// here; they would leak through the public restaurant page's RSC payload.
export interface MustEatPreview {
  _id: string;
  order?: number;
}

const RESTAURANT_SIBLING_LIMIT = 3;
const CATEGORY_LIMIT = 2;

// Der Bezirk füllt Überschneidungen mit den Kategorie-Empfehlungen auf.
const restaurantPageParams = (slug: string, articleLocale: string = 'de') => ({
  slug,
  siblingLimit: RESTAURANT_SIBLING_LIMIT + CATEGORY_LIMIT,
  articleLimit: 2,
  articleLocale,
});

interface CategoryPicks {
  slug: string;
  spots: RestaurantRecommendation[];
}

interface RestaurantPageRow extends Restaurant {
  categoryPicks?: CategoryPicks[];
  mustEats?: MustEatPreview[];
  articles?: RestaurantArticleCard[];
  siblingsAfter?: RestaurantRecommendation[];
  siblingsWrap?: RestaurantRecommendation[];
}

interface RestaurantPageData {
  recommendation?: CategoryPicks;
  restaurant: Restaurant;
  mustEats: MustEatPreview[];
  articles: RestaurantArticleCard[];
  siblings: RestaurantRecommendation[];
}

/**
 * Das Datenpaket der Restaurant-Seite in einer Anfrage, statt Dokument und zwei
 * davon abhängigen Folgeabfragen nacheinander.
 *
 * `bezirk:<slug>` fehlt bei den Tags bewusst: den Slug kennt man vor dem Fetch
 * nicht, und der Webhook feuert bei Bezirks-Publishes ohnehin
 * `restaurant-siblings` (api/revalidate/route.ts).
 */
export async function getRestaurantPageData(slug: string, locale: string = 'de'): Promise<RestaurantPageData | null> {
  const row = await readSanity<RestaurantPageRow | null>(
    restaurantPageQuery,
    restaurantPageParams(slug, locale),
    {
      next: {
        revalidate: SANITY_REVALIDATE_SECONDS,
        // `news`, weil ein neuer oder umgeschriebener Artikel den „Im
        // Magazin"-Block auf jeder darin verlinkten Restaurant-Seite ändert;
        // ohne den Tag bliebe er bis zum Revalidate-Intervall leer. Es ist der
        // Tag, den der Webhook bei `newsArticle` feuert (nicht `newsArticle`
        // selbst, den feuert niemand).
        tags: [`restaurant:${slug}`, 'restaurant', 'mustEat', 'news', 'restaurant-siblings'],
      },
    }
  );
  if (!row) return null;

  const { mustEats, articles, categoryPicks, siblingsAfter, siblingsWrap, ...restaurant } = row;
  const used = new Set([slug]);
  function takeUnused(candidates: RestaurantRecommendation[], limit: number) {
    const selected: RestaurantRecommendation[] = [];
    for (const spot of candidates) {
      if (used.has(spot.slug)) continue;
      used.add(spot.slug);
      selected.push(spot);
      if (selected.length === limit) break;
    }
    return selected;
  }

  // Konkrete Kategorien wie Pizza haben Vorrang vor den allgemeinen Mahlzeiten.
  const available = categoryPicks?.filter(category =>
    category.spots.some(spot => spot.slug !== slug && spot.photo?.trim())
  );
  const chosen = available?.find(category => !['dinner', 'lunch'].includes(category.slug))
    ?? available?.[0];
  return {
    recommendation: chosen && {
      slug: chosen.slug,
      spots: takeUnused(chosen.spots.filter(spot => spot.photo?.trim()), CATEGORY_LIMIT),
    },
    restaurant: restaurant as Restaurant,
    mustEats: mustEats ?? [],
    articles: articles ?? [],
    siblings: takeUnused([...(siblingsAfter ?? []), ...(siblingsWrap ?? [])], RESTAURANT_SIBLING_LIMIT),
  };
}

export async function getAllBezirkeWithStats(): Promise<BezirkWithStats[]> {
  return readSanity<BezirkWithStats[]>(
    allBezirkeWithStatsQuery,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['bezirk', 'sitemap-bezirke'] } }
  );
}

export async function getBezirkBySlug(slug: string): Promise<BezirkDoc | null> {
  return readSanity<BezirkDoc | null>(
    bezirkBySlugQuery,
    { slug },
    // `bezirk` (generic) catches restaurant publishes — the webhook can't
    // resolve the restaurant's bezirk slug, so it fires the generic tag.
    { next: { revalidate: SANITY_INTRO_SECONDS, tags: [`bezirk:${slug}`, 'bezirk'] } }
  );
}

export async function getRestaurantsByBezirk(slug: string): Promise<RestaurantCard[]> {
  return readSanity<RestaurantCard[]>(
    restaurantsByBezirkQuery,
    { bezirkSlug: slug },
    {
      next: {
        revalidate: SANITY_REVALIDATE_SECONDS,
        tags: [`bezirk:${slug}`, 'bezirk', 'sitemap-restaurants', 'mustEat'],
      },
    }
  );
}

export async function getRestaurantsByCategory(categorySlug: string): Promise<RestaurantCard[]> {
  return readSanity<RestaurantCard[]>(
    restaurantsByCategoryQuery,
    { categorySlug },
    {
      next: {
        revalidate: SANITY_REVALIDATE_SECONDS,
        tags: [`category:${categorySlug}`, 'category-list', 'mustEat'],
      },
    }
  );
}

export async function getAllCategories(): Promise<CategoryDef[]> {
  return readSanity<CategoryDef[]>(
    allCategoriesQuery,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['category', 'category-list'] } }
  );
}

/**
 * Kategorien mit Spot-Zahl für Übersichten und weitere Kategorien.
 *
 * `category-list` ist die Aggregations-Marke, die der Revalidate-Webhook auch
 * bei jeder *Restaurant*-Publikation feuert (siehe api/revalidate/route.ts,
 * case 'restaurant'). Genau das braucht diese Query: Die Anzahl
 * ändert sich, sobald ein Restaurant die Kategorie wechselt oder schließt.
 */
export async function getAllCategoriesWithStats(): Promise<CategoryWithStats[]> {
  return readSanity<CategoryWithStats[]>(
    allCategoriesWithStatsQuery,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['category', 'category-list'] } }
  );
}

export async function getCategoryBySlug(slug: string): Promise<CategoryDef | null> {
  return readSanity<CategoryDef | null>(
    categoryBySlugQuery,
    { slug },
    { next: { revalidate: SANITY_INTRO_SECONDS, tags: [`category:${slug}`, 'category', 'category-list'] } }
  );
}

/** The newest `limit` articles, newest first, and how many there are in all. */
export async function getLatestNewsArticles(limit: number, locale: 'de' | 'en') {
  return readSanity<{ total: number; articles: (NewsArticle & { restaurantName?: string | null })[] }>(
    latestNewsArticlesQuery,
    { limit, locale },
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['news', 'restaurant'] } }
  );
}

export interface GuideTeaser {
  slug: string;
  title: string;
  excerpt?: string;
  /** Rubrik in der Sprache der Seite („Guide", „Kiez"). */
  kicker?: string;
  date?: string;
  imageUrl?: string;
  noIndex: boolean;
  /** Ausgabennummer im Heft-Archiv, die älteste ist 1. */
  issue?: number;
  /** Look des Hefts wie im Magazin (lib/magazineCover.ts). */
  cover?: CoverData | null;
}

/**
 * Überschrift, Anrisstext, Rubrik, Datum und Kartenbild eines Guides — alles,
 * was eine Artikel-Vorschau braucht, ohne seinen Fließtext. Der
 * Revalidate-Tag ist derselbe, den /api/revalidate beim Publish eines Artikels
 * feuert (`article:<slug>`) — der Querverweis auf der Kategorieseite zieht die
 * neue Überschrift damit im selben Moment nach wie der Artikel selbst.
 */
export async function getGuideTeaser(
  slug: string,
  locale: 'de' | 'en'
): Promise<GuideTeaser | null> {
  return readSanity<GuideTeaser | null>(
    guideTeaserBySlugQuery,
    { slug, locale },
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: [`article:${slug}`] } }
  );
}

/** Spot + Must-Eat counts for every pack, keyed by category slug. */
export const getPackContents = cache(async function getPackContents(): Promise<PackContentsIndex> {
  const raw = await readSanity<{
    categories: ({ slug: string } & PackContents)[];
    allBerlin: PackContents;
  }>(
    packContentsQuery,
    {},
    { next: { revalidate: SANITY_REVALIDATE_SECONDS, tags: ['pack-contents'] } }
  );
  return {
    byCategory: Object.fromEntries(raw.categories.map(({ slug, ...counts }) => [slug, counts])),
    allBerlin: raw.allBerlin,
  };
});

/**
 * Wartet im Sanity-Webhook, bis das API-CDN für genau die Abfrage, mit der die
 * Detailseite ihre Daten holt, den neuen Stand ausliefert.
 *
 * Die Seiten lesen über das CDN (lib/sanity.ts). Baut eine Seite nach der
 * Invalidierung neu, solange das CDN noch den alten Stand hat, hält sie den
 * alten bis zur 24-Stunden-Frist fest; eine feste Pause von fünf Sekunden
 * reicht dafür nicht immer. Deshalb fragt der Webhook dieselbe URL wie die
 * Seite (gleicher Client, gleiche Abfrage, gleiche Parameter) und vergleicht
 * mit der Antwort ohne CDN, bis beide übereinstimmen.
 *
 * Für Artikel, Restaurants, Karten, Bezirke und Kategorien mit Detailabfrage.
 * Alles andere wartet `fallbackMs`. Gibt nach `maxMs` auf, damit der
 * Webhook nicht in Sanitys Zeitlimit läuft.
 *
 * Eine Must-Eat-Karte hat keine eigene Seite, sie erscheint auf der Seite ihres
 * Spots. Deshalb wartet der Webhook bei ihr auf die Abfrage dieser Seite: Sonst
 * baute die Spot-Seite kurz nach dem Publish gegen ein CDN ohne die neue Karte
 * neu und bliebe so stehen. Ist die Karte gelöscht, findet die Abfrage keinen
 * Spot; dann bleibt es beim pauschalen Warten.
 */
export async function waitForFreshCdn(
  doc: { type?: string; slug?: string; id?: string },
  { fallbackMs = 5000, maxMs = 20000, stepMs = 2000 } = {}
): Promise<'fresh' | 'timeout' | 'fixed'> {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const liveClient = client.withConfig({ useCdn: false });
  const findRestaurantSlug = async () => {
    if (doc.type === 'restaurant') return doc.slug;
    if (doc.type !== 'mustEat' || !doc.id) return undefined;
    return liveClient.fetch<string | null>(
      mustEatRestaurantSlugQuery,
      { id: doc.id },
      { cache: 'no-store' }
    );
  };
  const restaurantSlug = await findRestaurantSlug();
  let query: string | null = null;
  let params: Record<string, unknown> = {};
  if (doc.type === 'newsArticle' && doc.slug) {
    query = articleBySlugQuery;
    params = { slug: doc.slug };
  } else if (doc.slug && (doc.type === 'bezirk' || doc.type === 'category')) {
    query = doc.type === 'bezirk' ? bezirkBySlugQuery : categoryBySlugQuery;
    params = { slug: doc.slug };
  } else if (restaurantSlug) {
    query = restaurantPageQuery;
    params = restaurantPageParams(restaurantSlug);
  }
  if (!query) {
    await sleep(fallbackMs);
    return 'fixed';
  }
  const live = JSON.stringify(await liveClient.fetch(query, params, { cache: 'no-store' }));
  const started = Date.now();
  for (;;) {
    const cdn = JSON.stringify(await readSanity(query, params, { cache: 'no-store' }));
    if (cdn === live) return 'fresh';
    if (Date.now() - started + stepMs > maxMs) return 'timeout';
    await sleep(stepMs);
  }
}

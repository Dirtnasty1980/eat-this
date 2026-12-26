import { localeUrl } from './locale-url';
import { hasEnContent } from './i18n/pickLocale';
import { GONE_SLUGS, staticRestaurantRedirect } from './seo/legacyRedirects';
import type { CategoryRef } from './types';

/**
 * Category data is sourced from the `category` document type in Sanity.
 * Use `getAllCategories()` / `getCategoryBySlug()` from `lib/sanity.server`
 * to fetch the canonical list at build/request time.
 *
 * This module only exposes locale-resolution helpers so consumers don't
 * each re-implement the DE/EN fallback logic.
 */

export interface CategoryDef {
  _id?: string;
  slug: string;
  name: string;
  nameEn?: string;
  description?: string;
  descriptionEn?: string;
  /**
   * Slugs of the curated best-of list, in editorial order. Only projected by
   * `categoryBySlugQuery`.
   */
  topSpots?: string[];
  pausedSpots?: { name: string; slug: string; descriptionEn?: string | null }[];
  /** Homepage: Top-Spots plus article recommendations in this category. */
  recommendedSpots?: string[];
}

/**
 * Eine Kategorie samt Hub-Zahlen. Nur `allCategoriesWithStatsQuery` projiziert
 * diese Felder — dieselbe Aufteilung wie bei `BezirkDoc`, wo die Detail-Query
 * die Statistik ebenfalls weglässt.
 */
export interface CategoryWithStats extends Pick<CategoryDef, '_id' | 'slug' | 'name' | 'nameEn'> {
  /** Offene Spots dieser Kategorie. */
  restaurantCount?: number;
}

export function pausedSpotLinks(cat: CategoryDef, locale: 'de' | 'en') {
  return (cat.pausedSpots ?? [])
    .filter(({ slug }) => !GONE_SLUGS.has(slug) && !staticRestaurantRedirect(slug))
    .map(spot => {
      const path = `/restaurant/${spot.slug}`;
      // Ein explizites locale="de" erzwingt in next-intl den Umweg über /de/.
      const href = locale === 'en' && !hasEnContent(spot) ? localeUrl('de', path) : path;
      return { name: spot.name, href };
    });
}

/** DE/EN display label for a category, falling back to the other locale when one is missing. */
export function localizedCategoryName(cat: CategoryRef | CategoryDef, locale: 'de' | 'en'): string {
  if (locale === 'en') return cat.nameEn || cat.name;
  return cat.name || cat.nameEn || cat.slug;
}

/** DE/EN blurb for a category — empty string when neither is set. */
export function localizedCategoryBlurb(cat: CategoryDef, locale: 'de' | 'en'): string {
  if (locale === 'en') return cat.descriptionEn || cat.description || '';
  return cat.description || cat.descriptionEn || '';
}

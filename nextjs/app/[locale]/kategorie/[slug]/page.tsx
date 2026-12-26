import { venueIdentity } from '@/lib/json-ld/venue';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import {
  getRestaurantsByCategory,
  getCategoryBySlug,
  getAllCategories,
  getAllCategoriesWithStats,
  getGuideTeaser,
} from '@/lib/sanity.server';
import { localizedCategoryName, localizedCategoryBlurb, pausedSpotLinks } from '@/lib/categories';
import { buildCategoryTitle, buildCategoryDescription } from '@/lib/seo/categoryMeta';
import { hubSections } from '@/lib/curated-ranking';
import { categoryMagazineSlugs } from '@/lib/seo/crossLinks';
import { formatPriceLabel } from '@/app/components/map/restaurantDetail.helpers';
import { buildWebPageNodes, serializeJsonLd } from '@/lib/json-ld';
import { schemaImageUrl } from '@/lib/sanity-image-presets';
import { OG_CARD_VERSION, OG_PACK_VERSION, SITE_URL } from '@/lib/constants';
import { localeUrl } from '@/lib/locale-url';
import { buildHreflangAlternates, toOgLocale } from '@/lib/seo/metadata';
import { metadataSource } from '@/lib/seo/metadataSource';
import { buildBrandedTitle } from '@/lib/seo/metadata-text';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import styles from '@/app/components/HubIssue.module.css';
import { CategoryRecommendations } from '@/app/components/CategoryGallery';
import { FavoritesTitle, IssueGuides, IssueSpots } from '@/app/components/HubIssue';
import HubHeader from '@/app/components/HubHeader';
import HubBackToTop from '@/app/components/HubBackToTop';
import KategorieBoost from '@/app/components/KategorieBoost';

// Titelmotive stammen immer aus den aktuell freigegebenen Fotos der Rubrik.
const coverSpots: Record<string, string> = {
  breakfast: 'father-carpenter',
  coffee: 'bonanza-coffee-mitte',
  dinner: 'bergmanns',
  drinks: 'arturo',
  'fast-food': 'goldies',
  'fine-dining': 'jungbluth',
  lunch: 'barkinkitchen',
  pizza: 'mamida',
  sweets: 'five-elephant-mitte',
};

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
}

// Categories with their own booster pack art (public/pics/og/og_<slug>.png and
// og_<slug>-square.png, from scripts/build-brand-cards.mts). Bump OG_PACK_VERSION
// to force a re-fetch by Google and social caches.
const PACK_OG_SLUGS = new Set([
  'breakfast',
  'coffee',
  'dinner',
  'drinks',
  'fast-food',
  'fine-dining',
  'lunch',
  'pizza',
  'sweets',
]);

// Match SANITY_INTRO_SECONDS in lib/constants.ts. Next requires a literal.
export const revalidate = 3600;

/**
 * Das Bild, das diese Seite nach außen vertritt: das Pack der Rubrik auf Papier.
 * Breit (Pack plus Wortmarke) für Link-Vorschauen, quadratisch (nur das Pack) als
 * `primaryImageOfPage`, weil Google das Bild neben dem Treffer quadratisch zuschneidet.
 * Ohne eigenes Bild als `primaryImageOfPage` zeigte Google ein beliebiges Restaurantfoto.
 */
function categorySocialImage(slug: string): string {
  return PACK_OG_SLUGS.has(slug)
    ? `${SITE_URL}/pics/og/og_${slug}.png?v=${OG_PACK_VERSION}`
    : `${SITE_URL}/pics/og-card.png?v=${OG_CARD_VERSION}`;
}

function categorySearchImage(slug: string): string {
  return PACK_OG_SLUGS.has(slug)
    ? `${SITE_URL}/pics/og/og_${slug}-square.png?v=${OG_PACK_VERSION}`
    : `${SITE_URL}/pics/og-card-square.png?v=${OG_CARD_VERSION}`;
}

export async function generateStaticParams() {
  const cats = await getAllCategories();
  return routing.locales.flatMap((locale) => cats.map((c) => ({ locale, slug: c.slug })));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  // Beide Lesevorgänge zusammen absichern: die Beschreibung zählt die Spots,
  // eine halbe Antwort wäre eine falsche Zahl statt einer fehlenden.
  const data = await metadataSource(() =>
    Promise.all([getCategoryBySlug(slug), getRestaurantsByCategory(slug)])
  );
  if (!data) return {};
  const [c, restaurants] = data;
  if (!c) return {};
  const de = locale === 'de';
  const loc = de ? 'de' : 'en';
  const label = localizedCategoryName(c, loc);
  // Brandloser Suchbegriff; buildBrandedTitle ergänzt den kompakten Brand.
  // Suchsprache statt Katalog-Label: „Die beste Pizza in Berlin".
  const title = buildCategoryTitle(slug, label, loc, restaurants.length);
  const description = buildCategoryDescription({
    blurb: localizedCategoryBlurb(c, loc),
    restaurants,
    locale: loc,
  });
  const brandedTitle = buildBrandedTitle(title);
  const image = categorySocialImage(slug);
  const alternates = buildHreflangAlternates(`/kategorie/${slug}`, de ? 'de' : 'en');
  return {
    title: { absolute: brandedTitle },
    description,
    alternates,
    openGraph: {
      title: brandedTitle,
      description,
      url: alternates.canonical,
      type: 'website',
      locale: toOgLocale(de ? 'de' : 'en'),
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: `${label} Pack — Eat This Berlin`,
        },
      ],
    },
  };
}

export default async function KategorieDetailPage({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const de = locale === 'de';
  const loc = de ? 'de' : 'en';

  const guideSlugs = categoryMagazineSlugs(slug);
  // Der Pack-Ausgang lässt leere Kategorien weg und nutzt denselben
  // Data-Cache-Eintrag wie die Übersicht.
  const [c, restaurants, guides, alleKategorien] = await Promise.all([
    getCategoryBySlug(slug),
    getRestaurantsByCategory(slug),
    Promise.all(guideSlugs.map((s) => getGuideTeaser(s, loc))),
    getAllCategoriesWithStats(),
  ]);
  if (!c) notFound();
  const paused = pausedSpotLinks(c, loc);
  const label = localizedCategoryName(c, loc);
  const blurb = localizedCategoryBlurb(c, loc);
  const { curated, opening, directory } = hubSections(restaurants, c.topSpots);
  const showCuratedPizzaTips = loc === 'en' && slug === 'pizza' && curated;
  const orderedRestaurants = [...opening, ...directory];
  const photo = directory.find(spot => spot.slug === coverSpots[slug])?.photo
    ?? directory.find(spot => spot.photo)?.photo ?? opening.find(spot => spot.photo)?.photo;

  const nachbarKategorien = alleKategorien
    .filter((x) => x.slug && x.slug !== slug && (x.restaurantCount ?? 0) > 0)
    .map((x) => ({
      slug: x.slug,
      label: localizedCategoryName(x, loc),
      count: x.restaurantCount,
    }));

  const jsonLd = serializeJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      // Das Pack der Rubrik, nicht das erste Restaurantfoto: ein beliebiger Spot
      // aus der Liste wäre bei jedem Re-Crawl potenziell ein anderer, und keiner
      // davon stellt die Rubrik dar. Open Graph zeigt dasselbe Pack im Breitformat.
      ...buildWebPageNodes({
        pageUrl: localeUrl(locale, `/kategorie/${slug}`),
        locale: loc,
        image: categorySearchImage(slug),
        caption: buildCategoryTitle(slug, label, loc, restaurants.length),
      }),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'eat this.',
            item: localeUrl(locale, '/'),
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: de ? 'Kategorien' : 'Categories',
            item: localeUrl(locale, '/kategorie'),
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: label,
            item: localeUrl(locale, `/kategorie/${slug}`),
          },
        ],
      },
      {
        '@type': 'ItemList',
        name: buildCategoryTitle(slug, label, loc, restaurants.length),
        numberOfItems: orderedRestaurants.length,
        itemListElement: orderedRestaurants.map((r, i) => {
          const priceLabel = formatPriceLabel(r, loc);
          return {
            '@type': 'ListItem',
            position: i + 1,
            item: {
              ...venueIdentity(locale, r.slug, r.cuisineType),
              name: r.name,
              // Licence-gated like the bezirk list — see lib/json-ld/bezirk.ts.
              ...(r.photo && { image: schemaImageUrl(r.photo) }),
              ...(priceLabel && { priceRange: priceLabel }),
            },
          };
        }),
      },
    ],
  });

  return (
    <>
      <script
        id={`schema-kategorie-${slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <main className={`${styles.page} ${styles.detailPage}`}>
        <HubHeader
          kind="category"
          slug={slug}
          name={label}
          description={blurb || ''}
          photos={photo ? [photo] : []}
          locale={loc}
        />

        {opening.length > 0 && (
          <section id="restaurants">
            {curated ? <FavoritesTitle /> : (
              <h2 className={styles.secTitle}>{de ? 'Unsere Empfehlungen' : 'Our recommendations'}</h2>
            )}
            <IssueSpots restaurants={opening} locale={loc} kind="category" showTipsInline={showCuratedPizzaTips} />
          </section>
        )}

        <IssueGuides guides={guides} locale={loc} />

        {directory.length > 0 && (
          <section id="alle" aria-labelledby="more-spots-title">
            <h2 id="more-spots-title" className={styles.secTitle}>
              {de ? 'Weitere Spots' : 'More spots'}
            </h2>
            <IssueSpots restaurants={directory} locale={loc} kind="category" layout="directory" />
          </section>
        )}

        {paused.length > 0 && (
          <section id="paused-spots" aria-labelledby="paused-title" className={styles.paused}>
            <h2 id="paused-title">{de ? 'Vorübergehend geschlossen' : 'Temporarily closed'}</h2>
            <ul>
              {paused.map(spot => (
                <li key={spot.href}>
                  <Link href={spot.href} prefetch={false}>
                    {spot.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <KategorieBoost categorySlug={c.slug} categoryName={label} locale={loc} />
        <CategoryRecommendations
          items={nachbarKategorien}
          heading={de ? 'Oder doch …?' : 'Or maybe …?'}
        />
        <HubBackToTop locale={loc} />
      </main>
    </>
  );
}

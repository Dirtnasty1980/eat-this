import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { getAllCategoriesWithStats } from '@/lib/sanity.server';
import { localizedCategoryName } from '@/lib/categories';
import { serializeJsonLd } from '@/lib/json-ld';
import { localeUrl } from '@/lib/locale-url';
import { buildHreflangAlternates, toOgLocale } from '@/lib/seo/metadata';

import { OG_CARD_VERSION, SITE_URL } from '@/lib/constants';
import styles from '@/app/components/HubIssue.module.css';
import MagazineShelf from '@/app/components/MagazineShelf';
import CategoryGallery from '@/app/components/CategoryGallery';
import { latestIssues } from '@/lib/home/getHomeData';

const categoryOrder = ['breakfast', 'coffee', 'lunch', 'fast-food', 'pizza', 'dinner', 'fine-dining', 'drinks', 'sweets'];

function categoryPosition(slug: string) {
  const index = categoryOrder.indexOf(slug);
  return index < 0 ? categoryOrder.length : index;
}

interface PageProps {
  params: Promise<{ locale: string }>;
}

// 24 Stunden. Die Frist ist nicht der Weg, auf dem Inhalte live gehen — das ist
// der Sanity-Webhook auf /api/revalidate. Hintergrund und Bedingung an dieser
// Zahl: SANITY_REVALIDATE_SECONDS in lib/constants.ts. Next verlangt hier einen
// statisch lesbaren Wert, deshalb die Zahl statt der Konstante.
export const revalidate = 86400;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const de = locale === 'de';
  const title = de ? 'Essen in Berlin nach Anlass und Tageszeit' : 'Berlin restaurants by category';
  const description = de
    ? 'Finde in Berlin ein Café zum Frühstück, ein Restaurant zum Mittagessen oder Pizza für den Abend. Wähle eine Kategorie und entdecke die passenden Adressen.'
    : 'Berlin restaurants by occasion — breakfast, lunch, dinner, coffee, sweets, and pizza.';
  const alternates = buildHreflangAlternates('/kategorie', de ? 'de' : 'en');
  return {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      url: alternates.canonical,
      type: 'website',
      locale: toOgLocale(de ? 'de' : 'en'),
      images: [
        {
          url: `${SITE_URL}/pics/og-card.png?v=${OG_CARD_VERSION}`,
          width: 1200,
          height: 630,
          alt: 'eat this. – We tell you what to eat',
        },
      ],
    },
  };
}

export default async function KategorieIndexPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const de = locale === 'de';
  const loc = de ? 'de' : 'en';
  // Leere Kategorien fliegen raus — dieselbe Regel wie auf dem Bezirks-Index:
  // eine Zeile ohne Spots ist eine Sackgasse für Leser und dünner Inhalt für
  // Google.
  const [allCategories, magazine] = await Promise.all([
    getAllCategoriesWithStats(),
    latestIssues(3, loc),
  ]);
  const categories = allCategories
    .filter((c) => (c.restaurantCount ?? 0) > 0)
    .sort((a, b) => categoryPosition(a.slug) - categoryPosition(b.slug));

  const jsonLd = serializeJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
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
        ],
      },
      {
        '@type': 'ItemList',
        itemListElement: categories.map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: localizedCategoryName(c, loc),
          url: localeUrl(locale, `/kategorie/${c.slug}`),
        })),
      },
    ],
  });

  return (
    <>
      <script
        id="schema-kategorie-index"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <main className={`${styles.page} ${styles.galleryPage}`}>
        <CategoryGallery
          locale={loc}
          items={categories.map((category) => ({
            slug: category.slug,
            label: localizedCategoryName(category, loc),
            count: category.restaurantCount,
          }))}
        />

        <MagazineShelf
          issues={magazine.map(({ image, ...issue }) => ({ ...issue, imageUrl: image ?? undefined }))}
          locale={loc}
          heading={de ? 'Magazin' : 'Magazine'}
        />
      </main>
    </>
  );
}

import type { Metadata, Viewport } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { OG_CARD_VERSION, SITE_URL } from '@/lib/constants';
import { buildHreflangAlternates, toOgLocale } from '@/lib/seo/metadata';
import { getMustEatsCatalogData } from '@/lib/map/server-initial-map-data';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === 'en';
  const copy = en
    ? {
        title: 'Must Eats in Berlin: What to Order and Where',
        description:
          'What to order in Berlin and where to find it. Discover our picks and collect your favourites as cards.',
      }
    : {
        title: 'Must Eats in Berlin: Was du wo bestellst',
        description:
          'Was lohnt sich in welchem Berliner Restaurant? Die Must-Eat-Karten zeigen dir einzelne Gerichte. Verdeckte Tipps deckst du mit deinem Konto vor Ort auf.',
      };
  const alternates = buildHreflangAlternates('/must-eats', en ? 'en' : 'de');

  return {
    title: copy.title,
    description: copy.description,
    alternates,
    openGraph: {
      title: copy.title,
      description: copy.description,
      url: alternates.canonical,
      type: 'website',
      images: [
        {
          url: `${SITE_URL}/pics/og-card.png?v=${OG_CARD_VERSION}`,
          width: 1200,
          height: 630,
          alt: 'eat this. – We tell you what to eat',
        },
      ],
      locale: toOgLocale(en ? 'en' : 'de'),
    },
  };
}

export async function generateViewport({ params }: PageProps): Promise<Viewport> {
  await params;
  return {
    themeColor: '#15120e',
  };
}

export default async function MustEatsPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [{ default: MustEatsSection }, initialMapData] = await Promise.all([
    import('@/app/components/MustEatsSection'),
    getMustEatsCatalogData(),
  ]);

  return <MustEatsSection initialMapData={initialMapData} locale={locale as 'de' | 'en'} />;
}

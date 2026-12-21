import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import {
  getBezirkBySlug,
  getRestaurantsByBezirk,
  getAllBezirkeWithStats,
  getGuideTeaser,
} from '@/lib/sanity.server';
import { buildBezirkJsonLd } from '@/lib/json-ld';
import { OG_CARD_VERSION, SITE_URL } from '@/lib/constants';
import { INDEXABLE_ROBOTS, buildHreflangAlternates, toOgLocale } from '@/lib/seo/metadata';
import { buildPlainTitle, truncateMetadataDescription } from '@/lib/seo/metadata-text';
import { pickLocale, hasEnContent } from '@/lib/i18n/pickLocale';
import { routing } from '@/i18n/routing';
import { hubSections } from '@/lib/curated-ranking';
import { bezirkGuideSlugs } from '@/lib/seo/crossLinks';
import styles from '@/app/components/HubIssue.module.css';
import { FavoritesTitle, IssueGuides, IssueSpots } from '@/app/components/HubIssue';
import HubBackToTop from '@/app/components/HubBackToTop';
import HubHeader from '@/app/components/HubHeader';
import DistrictMapReturn from '@/app/components/DistrictMapReturn';
import SiteFooter from '@/app/components/SiteFooter';

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
}

// 24 Stunden. Die Frist ist nicht der Weg, auf dem Inhalte live gehen — das ist
// der Sanity-Webhook auf /api/revalidate. Hintergrund und Bedingung an dieser
// Zahl: SANITY_REVALIDATE_SECONDS in lib/constants.ts. Next verlangt hier einen
// statisch lesbaren Wert, deshalb die Zahl statt der Konstante.
export const revalidate = 86400;

export async function generateStaticParams() {
  const bezirke = await getAllBezirkeWithStats();
  // Empty districts too, although their page only redirects (see below): a
  // redirect Next renders on demand sent `location` twice on EN (seen on Next 15.5),
  // which App Hosting joins to `/en/bezirk,/en/bezirk` — a 404. Prerendered,
  // the first request is a cache hit and carries one; so does every later
  // background revalidation.
  return routing.locales.flatMap((locale) => bezirke.map((b) => ({ locale, slug: b.slug })));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const b = await getBezirkBySlug(slug);
  if (!b) return {};
  const de = locale === 'de';
  const loc = de ? 'de' : 'en';

  // Brandlos in Sanity wie hier: die Bezirksseiten hängen keinen Marken-Suffix
  // an, siehe buildPlainTitle. Die 11 Zeichen gehen an den Titel selbst, damit
  // „Berlin" neben den Bezirksnamen passt: fast alle Impressionen dieser Seiten
  // kommen auf Anfragen mit „Berlin".
  const fallbackTitleDe = `Restaurants in Berlin-${b.name}`;
  const fallbackTitleEn = `Restaurants in Berlin-${b.name}`;
  const title = pickLocale(
    b.seo?.metaTitle || fallbackTitleDe,
    b.seo?.metaTitleEn || fallbackTitleEn,
    loc
  );

  const fallbackDescriptionDe = `Kuratierte Restaurant-Empfehlungen in ${b.name} (Berlin) — von Frühstück bis Dinner.`;
  const rawDescription = pickLocale(
    b.seo?.metaDescription || b.description || fallbackDescriptionDe,
    b.seo?.metaDescriptionEn || b.descriptionEn || undefined,
    loc
  );
  const description = rawDescription ? truncateMetadataDescription(rawDescription) : undefined;
  const pageTitle = buildPlainTitle(title ?? fallbackTitleDe);

  const image = `${SITE_URL}/pics/og-card.png?v=${OG_CARD_VERSION}`;

  const alternates = buildHreflangAlternates(`/bezirk/${slug}`, loc, {
    hasEnContent: hasEnContent(b),
  });

  return {
    title: { absolute: pageTitle },
    description,
    robots: b.seo?.noIndex ? 'noindex,nofollow' : INDEXABLE_ROBOTS,
    alternates,
    openGraph: {
      title: pageTitle,
      description,
      url: alternates.canonical,
      images: [{ url: image, width: 1200, height: 630, alt: b.name }],
      type: 'website',
      locale: toOgLocale(loc),
    },
  };
}

export default async function BezirkDetailPage({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const de = locale === 'de';
  const loc = de ? 'de' : 'en';

  const [b, restaurants, guides] = await Promise.all([
    getBezirkBySlug(slug),
    getRestaurantsByBezirk(slug),
    Promise.all(bezirkGuideSlugs(slug).map((s) => getGuideTeaser(s, loc))),
  ]);
  if (!b) notFound();
  // A district without spots renders the head around an empty grid — dead end +
  // thin content. Such pages 301 to the district index rather than 404; the
  // page reappears automatically via ISR once a restaurant references the
  // bezirk (the sitemap drops it meanwhile, see sitemap-entries.ts).
  if (restaurants.length === 0) {
    permanentRedirect(locale === 'de' ? '/bezirk' : `/${locale}/bezirk`);
  }

  const description = pickLocale(b.description, b.descriptionEn, loc)?.trim() ?? '';
  const isMitte = slug === 'mitte';
  const { curated, opening, directory } = hubSections(restaurants, b.topSpots);
  const moreTitle = directory.length === 1
    ? (de ? 'Noch ein Spot in' : 'One more spot in')
    : (de ? 'Weitere Spots in' : 'More spots in');
  // Für Mitte bilden Bar und Pizza das Titelmotiv. Es kommen nur aktuell
  // freigegebene Fotos aus diesem Bezirk infrage.
  const cover = isMitte ? ['coccodrillo', 'w-pizza-mitte'] : [];
  const photos = new Set<string>();
  for (const spot of [
    ...cover.map(slug => restaurants.find(spot => spot.slug === slug)),
    ...opening.slice(3), ...directory, ...opening.slice(0, 3),
  ]) {
    if (spot?.photo) photos.add(spot.photo);
    if (photos.size === 2) break;
  }

  const jsonLd = buildBezirkJsonLd({
    bezirk: b,
    // `position` im ItemList ist eine Rangbehauptung — Schema und Seite dürfen
    // sich nicht widersprechen, also exakt die Anzeigereihenfolge.
    restaurants: [...opening, ...directory],
    locale,
    districtsLabel: de ? 'Bezirke' : 'Districts',
  });

  return (
    <>
      <script
        id={`schema-bezirk-${slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <main className={`${styles.page} ${styles.detailPage}`}>
        <HubHeader
          kind="district"
          slug={slug}
          name={b.name}
          titlePrefix={isMitte ? (de ? 'Restaurants in Berlin-' : 'Where to eat in Berlin ') : undefined}
          description={description}
          photos={[...photos]}
          locale={loc}
        />

        <section id="restaurants">
          {curated ? <FavoritesTitle /> : (
            <h2 className={styles.secTitle}>{de ? 'Wo du essen solltest' : 'Where to eat'}</h2>
          )}
          <IssueSpots restaurants={opening} locale={loc} />
        </section>

        <IssueGuides guides={guides} locale={loc} />

        {directory.length > 0 && (
          <section aria-labelledby="district-more-title">
            <h2 id="district-more-title" className={styles.secTitle}>
              {moreTitle} {b.name}
            </h2>
            <IssueSpots restaurants={directory} locale={loc} layout="directory" />
          </section>
        )}
        <HubBackToTop locale={loc} />
      </main>
      <DistrictMapReturn locale={loc} slug={slug} />
      <SiteFooter />
    </>
  );
}

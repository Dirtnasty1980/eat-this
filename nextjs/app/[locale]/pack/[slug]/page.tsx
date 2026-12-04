import PackPreview from '@/app/components/PackPreview';
import { notFound } from 'next/navigation';
import { PackOwnershipProvider } from '@/app/components/PackOwnership';
import type { Metadata } from 'next';
import Image from '@/app/components/SiteImage';
import { setRequestLocale } from 'next-intl/server';
import { getPackContents } from '@/lib/sanity.server';
import { categoryArt } from '@/lib/categoryArt';
import { hreflangAlternates } from '@/lib/seo/metadata';
import { buildBrandedTitle } from '@/lib/seo/metadata-text';
import { resolvePackByUrlSlug } from '@/lib/pack/packDetail';
import PackCheckout from '@/app/components/PackCheckout';
import AllBerlinBoard from '@/app/components/AllBerlinBoard';
import styles from './PackDetail.module.css';

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
}

// Public card previews use Firebase's runtime identity, unavailable in CI.
// Match the home and Must-Eats routes: hydrate public content at request time.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Nur die Kategorie-Packs haben eine Seite. All Berlin ist die Tafel auf /packs
// plus die „Was drin ist"-Sheet; /pack/all-berlin gibt es nicht.

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const pack = resolvePackByUrlSlug(slug);
  if (!pack || pack.type !== 'category' || !pack.slug) return {};
  const de = locale === 'de';
  return {
    title: { absolute: buildBrandedTitle(`${pack.displayName} Booster Pack`) },
    description: pack.description[de ? 'de' : 'en'],
    // Conversion page reached from the app — keep it out of the index so it
    // doesn't cannibalise the /kategorie SEO pages, but let links be followed.
    robots: { index: false, follow: true },
    // Packs are always bilingual (CATALOG ships de+en copy), so emit the full
    // de/en/x-default set like every other route instead of a bare canonical.
    alternates: hreflangAlternates(`/pack/${slug}`, de ? 'de' : 'en'),
  };
}

const copy = {
  de: {
    pack: 'Pack',
    soon: 'Kommt bald',
  },
  en: {
    pack: 'Pack',
    soon: 'Coming soon',
  },
} as const;

export default async function PackDetailPage({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const loc: 'de' | 'en' = locale === 'de' ? 'de' : 'en';
  const t = copy[loc];

  const pack = resolvePackByUrlSlug(slug);
  if (!pack || pack.type !== 'category' || !pack.slug) notFound();
  const categorySlug = pack.slug;
  const packContents = await getPackContents();

  /* Ein Pack ohne Karte ist eine leere Schachtel. Die Seite bleibt (die
     Kategorie kommt ja), der Kaufknopf nicht. Die Zahl selbst steht nirgends:
     Das Produkt nennt seine Zahlen nicht, sie beantwortet hier nur diese eine
     Ja/Nein-Frage. */
  const empty = (packContents.byCategory[categorySlug]?.mustEats ?? 0) === 0;
  const art = categoryArt(categorySlug);
  const heroName = pack.displayName;

  return (
    <PackOwnershipProvider>
      <main className={styles.page}>
        <div className={styles.inner}>
          <section className={styles.hero}>
            <div className={styles.copy}>
              <h1 className={styles.name}>
                {heroName}
                <br />
                {t.pack}
              </h1>
              <p className={`et-label ${styles.spectrum}`}>{pack.spectrum[loc]}</p>
              <p className={styles.sub}>
                {loc === 'de'
                  ? categorySlug === 'fast-food'
                    ? 'Unsere Fast-Food-Empfehlungen für Berlin: was du wo bestellen solltest. Mit diesem Pack schaltest du die passenden Must Eats auf deiner Map frei.'
                    : 'Was du wo bestellen solltest. Mit diesem Pack liegen die Must Eats dieser Kategorie auf deiner Map offen.'
                  : categorySlug === 'fast-food'
                    ? 'Our fast food recommendations for Berlin: what to order and where. This pack unlocks the matching Must Eats on your map.'
                    : 'What to order and where. This pack reveals the Must Eats in this category on your map.'}
              </p>


            </div>

            {art && (
              <div className={styles.stage}>
                <Image
                  src={art}
                  alt={`${heroName} ${t.pack}`}
                  width={420}
                  height={656}
                  sizes="(max-width: 767.98px) 210px, (min-width: 1600px) 520px, 400px"
                  priority
                  className={styles.packArt}
                />
              </div>
            )}
            <div className={styles.actions}>
              {empty ? (
                <p className={styles.soon}>{t.soon}</p>
              ) : (
                <PackCheckout pack={pack} locale={loc} />
              )}
            </div>
          </section>

          {!empty && <PackPreview locale={loc} category={categorySlug} />}



          <div className={styles.upsell}>
            <AllBerlinBoard
              locale={loc}
              variant="upsell"
              headingLevel="h2"
            />
          </div>
        </div>
      </main>
    </PackOwnershipProvider>
  );
}

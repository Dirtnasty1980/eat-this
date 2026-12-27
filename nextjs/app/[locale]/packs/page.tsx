import PackPreview from '@/app/components/PackPreview';
import { PackOwnershipProvider } from '@/app/components/PackOwnership';
import type { Metadata } from 'next';
import Image from '@/app/components/SiteImage';
import { setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { CATALOG } from '@/lib/stripe-catalog';
import { categoryArt } from '@/lib/categoryArt';
import { packUrlSlug } from '@/lib/pack/packDetail';
import { packCoverage } from '@/lib/pack/coverage.server';
import { hreflangAlternates } from '@/lib/seo/metadata';
import AllBerlinBoard from '@/app/components/AllBerlinBoard';
import styles from './PacksOverview.module.css';

interface PageProps {
  params: Promise<{ locale: string }>;
}

// Public card previews use Firebase's runtime identity, unavailable in CI.
// Match the home and Must-Eats routes: hydrate public content at request time.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const de = locale !== 'en';
  return {
    title: de ? 'Booster Packs kaufen' : 'Buy Booster Packs',
    description: de
      ? 'Entdecke deine nächsten Must Eats in Berlin. Wähle dein Lieblings-Pack oder schalte mit All Berlin alle Empfehlungen frei.'
      : 'Discover your next Must Eats in Berlin. Pick your favourite pack or unlock every recommendation with All Berlin.',
    robots: { index: false, follow: true },
    alternates: hreflangAlternates('/packs', de ? 'de' : 'en'),
  };
}

const categoryPacks = Object.values(CATALOG).filter((p) => p.type === 'category');

const copy = {
  de: {
    kicker: 'Einzeln',
    categoryTitle: 'Kategorie-Packs',
    categoryLead: 'Kaffee, Dinner oder Drinks – finde das Pack, auf das du Lust hast.',
    view: 'Ansehen',
    soon: 'Kommt bald',
  },
  en: {
    kicker: 'One by one',
    categoryTitle: 'Category Packs',
    categoryLead: 'Coffee, dinner or drinks – find the pack you’re in the mood for.',
    view: 'View',
    soon: 'Coming soon',
  },
} as const;

export default async function PacksOverviewPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc: 'de' | 'en' = locale === 'en' ? 'en' : 'de';
  const t = copy[loc];
  const coverage = await packCoverage(null);

  return (
    <PackOwnershipProvider initial={coverage}>
      <main className={styles.page}>
        <div className={styles.wrap}>
          <h1 className={`et-page-title ${styles.pageTitle}`}>Booster Packs</h1>
          <AllBerlinBoard
            locale={loc}
            variant="hero"
            headingLevel="h2"
            priority
          />

          <section className={styles.catalog} aria-labelledby="packs-catalog-title">
            <div className={styles.catalogHead}>
              <p className={`et-label ${styles.kicker}`}>{t.kicker}</p>
              <h2 id="packs-catalog-title" className={styles.sectionTitle}>
                {t.categoryTitle}
              </h2>
              <p className={styles.sectionLead}>{t.categoryLead}</p>
            </div>

            <ul className={styles.grid} role="list">
              {categoryPacks.map((pack) => {
                const art = pack.slug ? categoryArt(pack.slug) : null;
                const href = `/pack/${packUrlSlug(pack)}`;
                /* Ein Pack ohne Karte ist kein Produkt, sondern eine leere
                   Schachtel. Es bleibt sichtbar (die Kategorie kommt ja), aber
                   es ist nicht käuflich. Wie viele Karten drin sind, steht
                   nirgends: Das Produkt nennt seine Zahlen nicht. Umso mehr
                   hängt der Fehlkauf an diesem Riegel. */
                const empty = coverage[pack.packId].total === 0;

                return (
                  <li key={pack.packId}>
                    <Link href={href} className={styles.tile}>
                      <span className={styles.packLink} aria-hidden="true">
                        {art && (
                          <Image
                            src={art}
                            alt=""
                            width={550}
                            height={813}
                            sizes="(max-width: 559px) 120px, 170px"
                            className={styles.art}
                          />
                        )}
                      </span>
                      <div className={styles.info}>
                        <span className={styles.tileName}>{pack.displayName}</span>
                        <p className={styles.spectrum}>{pack.spectrum[loc]}</p>

                        {empty ? (
                          <span className={styles.soon}>{t.soon}</span>
                        ) : (
                          <span className={`et-btn et-btn-sm ${styles.view}`}>{t.view}</span>
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <PackPreview locale={loc} />
        </div>
      </main>
    </PackOwnershipProvider>
  );
}

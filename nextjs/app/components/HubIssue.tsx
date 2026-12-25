import Image from './SiteImage';
import { BRAND_WORDMARK } from '@/lib/constants';
import type { GuideTeaser } from '@/lib/sanity.server';
import type { RestaurantCard } from '@/lib/types';
import { pickLocale } from '@/lib/i18n/pickLocale';
import MagazineShelf from './MagazineShelf';
import RestaurantSpotCard from './RestaurantSpotCard';
import styles from './HubIssue.module.css';

type Locale = 'de' | 'en';
type Spot = RestaurantCard;

export const spotAnchor = (slug: string) => `spot-${slug}`;

// Statt einer einzelnen Karte am Ende zwei gleich breite Paare bilden.
function startsPair(index: number, count: number) {
  const remaining = count - index;
  return (remaining === 2 && count % 3 !== 0) || (remaining === 4 && count % 3 === 1);
}

export function FavoritesTitle() {
  return (
    <h2 className={`${styles.secTitle} ${styles.favoritesTitle}`}>
      <Image {...BRAND_WORDMARK} alt="Eat This" sizes="(max-width: 767px) 37vw, 222px" />
      <span>Favorites</span>
    </h2>
  );
}

export function IssueSpots({
  restaurants,
  locale,
  kind = 'district',
  showTipsInline = false,
  layout = 'featured',
}: {
  restaurants: Spot[];
  locale: Locale;
  kind?: 'category' | 'district';
  showTipsInline?: boolean;
  layout?: 'featured' | 'directory';
}) {
  const category = kind === 'category';
  return (
    <div data-issue-spots={layout} data-issue-kind={kind} className={`${styles.spots} ${layout === 'directory' ? styles.directory : styles.featured}`}>
      {restaurants.map((r, index) => {
        const desc = pickLocale(r.shortDescription, r.shortDescriptionEn, locale);
        const tip = showTipsInline ? (locale === 'de' ? r.tip : r.tipEn)?.trim() : undefined;
        const pairStart = layout === 'featured' && startsPair(index, restaurants.length);
        return (
          <article key={r._id} className={styles.spot} id={spotAnchor(r.slug)} data-spot-card data-pair-start={pairStart || undefined}>
            <RestaurantSpotCard
              locale={locale}
              variant={layout}
              spot={{ ...r, district: category ? r.district || r.bezirk?.name : undefined }}
              description={desc}
              tip={tip}
              photoProps={layout === 'featured' ? {
                sizes: '(max-width: 767px) 92vw, (max-width: 1480px) 31vw, 444px',
              } : undefined}
            />
          </article>
        );
      })}
    </div>
  );
}

export function IssueGuides({
  guides,
  locale,
}: {
  guides: (GuideTeaser | null)[];
  locale: Locale;
}) {
  const shown = guides.filter((g): g is GuideTeaser => g !== null && !g.noIndex);
  if (shown.length === 0) return null;
  const title = locale === 'de' ? 'Magazin' : 'Magazine';
  return <MagazineShelf issues={shown} heading={title} locale={locale} />;
}

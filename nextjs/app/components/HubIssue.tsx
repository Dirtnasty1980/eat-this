import Image from './SiteImage';
import { BRAND_WORDMARK } from '@/lib/constants';
import type { GuideTeaser } from '@/lib/sanity.server';
import type { RestaurantCard } from '@/lib/types';
import { pickLocale } from '@/lib/i18n/pickLocale';
import MagazineShelf from './MagazineShelf';
import RestaurantSpotCard from './RestaurantSpotCard';
import styles from './HubIssue.module.css';

type Locale = 'de' | 'en';
type Spot = RestaurantCard & { href?: string };

export const spotAnchor = (slug: string) => `spot-${slug}`;

export function FavoritesTitle() {
  return (
    <h2 className={`${styles.secTitle} ${styles.favoritesTitle}`}>
      <Image {...BRAND_WORDMARK} alt="Eat This" sizes="(max-width: 767px) 37vw, 222px" />
      <span>Favorites</span>
    </h2>
  );
}

function FavoriteBadge() {
  return (
    <span className={styles.favoriteBadge} role="img" aria-label="Eat This Favorite">
      <span className="et-label et-label-paper">
        <Image {...BRAND_WORDMARK} alt="" sizes="72px" />
      </span>
      <em className="et-label">Favorite</em>
    </span>
  );
}

export function IssueSpots({
  restaurants,
  locale,
  kind = 'district',
  showTipsInline = false,
  layout = 'featured',
  favorites = false,
}: {
  restaurants: Spot[];
  locale: Locale;
  kind?: 'category' | 'district';
  showTipsInline?: boolean;
  layout?: 'featured' | 'directory';
  favorites?: boolean;
}) {
  const category = kind === 'category';
  const districtDirectory = !category && layout === 'directory';
  return (
    <div data-issue-spots={layout} data-district-directory={districtDirectory ? '' : undefined}
      className={`${styles.spots} ${layout === 'directory' ? styles.directory : styles.featured}`}>
      {restaurants.map((r, index) => {
        const desc = pickLocale(r.shortDescription, r.shortDescriptionEn, locale);
        const tip = showTipsInline ? (locale === 'de' ? r.tip : r.tipEn)?.trim() : undefined;
        return (
          <article key={r._id} className={styles.spot} id={spotAnchor(r.slug)} data-spot-card>
            <RestaurantSpotCard
              locale={locale}
              variant={layout}
              districtDirectory={districtDirectory}
              status={favorites && layout === 'featured' && <FavoriteBadge />}
              spot={{ ...r, district: category ? r.district || r.bezirk?.name : undefined }}
              spotHref={r.href}
              description={desc}
              tip={tip}
              photoProps={layout === 'featured' ? {
                ...(index === 0 && { loading: 'eager', fetchPriority: 'high' }),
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

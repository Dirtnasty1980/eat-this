import { Fragment, type ReactNode } from 'react';
import Image from './SiteImage';
import { BRAND_WORDMARK } from '@/lib/constants';
import { categoryArt } from '@/lib/categoryArt';
import type { GuideTeaser } from '@/lib/sanity.server';
import type { RestaurantCard } from '@/lib/types';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { normalizeName } from '@/lib/normalizeName';
import { pickLocale } from '@/lib/i18n/pickLocale';
import { sanityCroppedSources, sanityImagePosition, sanitySrcSet } from '@/lib/sanity-image-presets';
import { formatPriceLabel } from '@/app/components/map/restaurantDetail.helpers';
import CategoryPackLink from './CategoryPackLink';
import MagazineShelf from './MagazineShelf';
import SpotLink from './SpotLink';
import styles from './HubIssue.module.css';

type Locale = 'de' | 'en';
type Spot = RestaurantCard;

export const spotAnchor = (slug: string) => `spot-${slug}`;

/** Küche, Bezirk (nur wo er nicht schon die Seite ist) und Preis. */
function metaLine(r: Spot, locale: Locale, showDistrict = false): ReactNode {
  const parts = [
    r.cuisineType && localizedCuisine(r.cuisineType, locale),
    showDistrict && (r.district || r.bezirk?.name),
    formatPriceLabel(r, locale),
  ].filter((part): part is string => Boolean(part));
  if (!parts.length) return null;
  // Jeder Teil bleibt beisammen: Umbrochen wird nur am „·", nie mitten in
  // „Prenzlauer Berg" oder „20–30 €".
  return parts.map((part, index) => (
    <Fragment key={part}>
      {index > 0 && ' · '}
      <span className={styles.metaPart}>{part}</span>
    </Fragment>
  ));
}

export function IssuePhoto({
  src,
  name,
  sizes,
  widths,
  eager = false,
  aspectRatio,
}: {
  src?: string | null;
  /** Gibt ohne Foto die Initiale her. */
  name: string;
  sizes: string;
  widths: number[];
  eager?: boolean;
  aspectRatio: number;
}) {
  if (!src) {
    return (
      <span className={styles.initial} aria-hidden="true">
        {normalizeName(name).charAt(0)}
      </span>
    );
  }
  const crop = sanityCroppedSources(src, widths, aspectRatio, aspectRatio === 1 ? 65 : 80);
  return (
    /* Sanity liefert die Grössen selbst; der App-Hosting-Proxy rechnete sie
       nur noch einmal. */
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={crop?.src ?? src}
      srcSet={crop?.srcSet ?? sanitySrcSet(src, widths, 75)}
      sizes={sizes}
      style={{ objectPosition: sanityImagePosition(src) }}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'low'}
      decoding={eager ? 'auto' : 'async'}
    />
  );
}

// Drei Spots je Reihe. Bei einem einzelnen Rest teilen sich die letzten
// vier eine Reihe. So passen Bildgrößen und Desktop-Raster zusammen.
function gridColumns(index: number, count: number) {
  const remaining = count - index;
  if (count === 1 || (count % 3 === 2 && remaining <= 2)) return 2;
  if (count % 3 === 1 && remaining <= 4) return 4;
  return 3;
}

const gridWidths = { 2: 678, 3: 444, 4: 327 } as const;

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
  showDistrict = false,
  showTipsInline = false,
  layout = 'grid',
}: {
  restaurants: Spot[];
  locale: Locale;
  /** Bezirk in der Metazeile — auf den Kategorieseiten. */
  showDistrict?: boolean;
  showTipsInline?: boolean;
  layout?: 'grid' | 'directory';
}) {
  const layoutClass = layout === 'directory' ? styles.directory : styles.featured;
  return (
    <div className={`${styles.spots} ${layoutClass}`}>
      {restaurants.map((r, index) => {
        const name = normalizeName(r.name);
        const meta = metaLine(r, locale, showDistrict);
        const desc = pickLocale(r.shortDescription, r.shortDescriptionEn, locale);
        const tip = showTipsInline ? (locale === 'de' ? r.tip : r.tipEn)?.trim() : undefined;
        const columns = layout === 'grid' ? gridColumns(index, restaurants.length) : undefined;
        return (
          <article key={r._id} className={styles.spot} id={spotAnchor(r.slug)} data-spot-card data-columns={columns}>
            <h3 className={styles.spotName}>
              <SpotLink href={`/restaurant/${r.slug}`}>{name}</SpotLink>
            </h3>
            {meta && <p className={styles.deck}>{meta}</p>}
            <span className={styles.spotPhoto}>
              <span className={styles.spotPhotoCrop} data-spot-photo>
                <IssuePhoto
                  src={r.photo}
                  name={r.name}
                  sizes={columns
                    ? `(max-width: 767px) 92vw, (max-width: 1023px) 44vw, ${gridWidths[columns]}px`
                    : '(max-width: 599px) 88px, 120px'}
                  widths={columns ? [400, 640, 750, 828, 960, 1320] : [192, 288, 432]}
                  aspectRatio={columns ? 4 / 3 : 1}
                />
              </span>
            </span>
            {(desc || tip) && (
              <div className={styles.text}>
                {desc && <p>{desc}</p>}
                {tip && <p><strong>{tip}</strong></p>}
              </div>
            )}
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

/** Four illustrated packs offer another category at the end of a visit. */
export function IssueCategories({ items, heading }: {
  items: { slug: string; label: string }[];
  heading: string;
}) {
  const order = ['pizza', 'coffee', 'drinks', 'sweets', 'breakfast', 'lunch', 'dinner', 'fast-food', 'fine-dining'];
  const picks = order.flatMap(slug => items.filter(item => item.slug === slug)).slice(0, 4);
  if (!picks.length) return null;
  return (
    <nav className={styles.categoryMenu} aria-label={heading}>
      <h2 className={styles.secTitle}>{heading}</h2>
      <ul>
        {picks.map((item) => (
          <li key={item.slug}>
            <CategoryPackLink slug={item.slug}>
              <Image src={categoryArt(item.slug)!} alt="" width={160} height={240} sizes="(max-width: 767px) 128px, 200px" className={styles.shelfPack} />
              <span>{item.label}</span>
            </CategoryPackLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

import { getInitialSpotMustEatData } from '@/lib/must-eat/public-card-data.server';
import type { CSSProperties } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import {
  getRestaurantPageData,
  getGuideTeaser,
  getAllRestaurantSlugs,
  getAllRestaurantsLite,
} from '@/lib/sanity.server';
import { resolveLegacyRestaurantSlug } from '@/lib/seo/legacyRedirects';
import { buildRestaurantJsonLd } from '@/lib/json-ld';
import {
  buildCuratedRestaurantTitle,
  buildMenuRestaurantTitle,
  buildRestaurantTitle,
  truncateAtSentence,
} from '@/lib/seo/restaurantMeta';
import { SITE_URL } from '@/lib/constants';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { normalizeName, spotTitle } from '@/lib/normalizeName';
import { buildHreflangAlternates, restaurantRobots, toOgLocale } from '@/lib/seo/metadata';
import { metadataSource } from '@/lib/seo/metadataSource';
import { routing } from '@/i18n/routing';
import { pickLocale, hasEnContent } from '@/lib/i18n/pickLocale';
import {
  addressLines,
  classifyWebsite,
  formatPriceLabel,
} from '@/app/components/map/restaurantDetail.helpers';
import { PinIcon } from '@/app/components/map/icons';
import { restaurantMapHref } from '@/lib/map/restaurantMapHref';
import VisitHours from '@/app/components/VisitHours';
import { buildSpotFlow, type SpotSection } from '@/lib/spotFlow';
import { sanityImageSize, sanitySrcSet } from '@/lib/sanity-image-presets';
import MustEatTeaserSection from '@/app/components/MustEatTeaserSection';
import RestaurantDiscovery from '@/app/components/RestaurantDiscovery';
import RestaurantRecommendations from '@/app/components/RestaurantRecommendations';
import { Link } from '@/i18n/navigation';
import { restaurantInstagramUrl, restaurantMenuUrl } from '@/lib/restaurantLinks';
import { categoryGuideSlugs, otherFileAstoLocation } from '@/lib/seo/crossLinks';
import { localizedCategoryName } from '@/lib/categories';
import SpotArrival from '@/app/components/SpotArrival';
import RestaurantArticlesSection from '@/app/components/RestaurantArticlesSection';
import MapIntentLink from '@/app/components/MapIntentLink';
import { safeHttpUrl } from '@/lib/safeHttpUrl';
import { PhotoCredit, shownPhotoCredit } from '@/app/components/PhotoCredit';
import styles from './RestaurantPage.module.css';

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
}

function imageAssetKey(url: string | undefined): string {
  return url?.split('?')[0] ?? '';
}

/**
 * Obergrenze für den Titelgrad aus dem längsten Wort des Namens, in `cqi` der
 * Kopfspalte. Versalien laufen rund 0,62em breit; ein Wort mit n Zeichen passt
 * also bis 100cqi / (0,62·n) in eine Zeile.
 */
function titleFitStyle(name: string): CSSProperties {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length), 1);
  return { '--word-fit': `${(100 / (0.62 * longest + .22)).toFixed(2)}cqi` } as CSSProperties;
}

export async function generateStaticParams() {
  const slugs = await getAllRestaurantSlugs();
  return routing.locales.flatMap((locale) => slugs.map((slug) => ({ locale, slug })));
}

// 24 Stunden. Die Frist ist nicht der Weg, auf dem Inhalte live gehen — das ist
// der Sanity-Webhook auf /api/revalidate. Hintergrund und Bedingung an dieser
// Zahl: SANITY_REVALIDATE_SECONDS in lib/constants.ts. Next verlangt hier einen
// statisch lesbaren Wert, deshalb die Zahl statt der Konstante.
export const revalidate = 86400;

function closedLabel(locale: string) {
  return locale === 'de' ? 'Dauerhaft geschlossen' : 'Permanently closed';
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  // Dieselbe Query wie im Seitenrumpf, damit Next die beiden Aufrufe zu EINER
  // Anfrage dedupliziert. Weicht eine der beiden Stellen ab, kostet die Seite
  // sofort zwei Anfragen statt einer.
  const page = await metadataSource(() => getRestaurantPageData(slug, locale));
  if (!page) return {};
  const r = page.restaurant;
  const loc = locale === 'de' ? 'de' : 'en';

  if (r.isOpen === false) {
    const title = `${r.name} – ${closedLabel(loc)}`;
    const alternates = buildHreflangAlternates(`/restaurant/${slug}`, loc);
    return {
      title: { absolute: title },
      description: title,
      robots: restaurantRobots(r),
      alternates,
      openGraph: { title, description: title, url: alternates.canonical, locale: toOgLocale(loc) },
      twitter: { card: 'summary', title, description: title },
    };
  }

  const districtName = r.bezirk?.name ?? r.district ?? null;

  const description = truncateAtSentence(
    pickLocale(
      r.seo?.metaDescription ||
        r.shortDescription ||
        r.tip ||
        r.description ||
        `${r.name} in Berlin${districtName ? `, ${districtName}` : ''}.`,
      r.seo?.metaDescriptionEn || r.shortDescriptionEn || r.tipEn || r.descriptionEn || undefined,
      loc
    ) ?? ''
  );
  // Sanity bleibt die redaktionelle Quelle. Die Ausgabeschicht ergänzt nur
  // fehlende Filialqualifizierer und hält den finalen Titel im SERP-Budget.
  const curatedTitle = pickLocale(
    r.seo?.metaTitle || undefined,
    r.seo?.metaTitleEn || undefined,
    loc
  );
  const builtTitle = buildRestaurantTitle({
    name: r.name,
    cuisineType: r.cuisineType,
    district: districtName,
    locale: loc,
  });
  const editorialTitle = curatedTitle
    ? buildCuratedRestaurantTitle(curatedTitle, r.name, districtName)
    : builtTitle;
  // In der Suche zählt, was die Seite beantwortet; geteilt wird der Laden.
  // Der Such-Title gilt darum nur für `<title>`, die Share-Karten behalten
  // den redaktionellen.
  const menuTitle = restaurantMenuUrl(r)
    ? buildMenuRestaurantTitle({
        name: r.name,
        hasPrice: Boolean(formatPriceLabel(r, loc)),
        hasHours: (r.openingHours?.length ?? 0) > 0,
        locale: loc,
      })
    : null;
  const preferEditorial = loc === 'de' && r.seo?.preferSearchTitleDe && r.seo.metaTitle?.trim();
  const title = preferEditorial ? editorialTitle : menuTitle ?? editorialTitle;

  // Branded share card: the dynamic OG route overlays name + cuisine + district
  // on the restaurant photo, with a brand card when there is none.
  const ogImage = `${SITE_URL}/api/og/restaurant?slug=${slug}&locale=${loc}`;

  const alternates = buildHreflangAlternates(`/restaurant/${slug}`, loc, {
    hasEnContent: hasEnContent(r),
  });

  return {
    title: { absolute: title },
    description,
    robots: restaurantRobots(r),
    alternates,
    openGraph: {
      title: editorialTitle,
      description,
      url: alternates.canonical,
      images: [{ url: ogImage, width: 1200, height: 630, alt: r.name }],
      type: 'website',
      locale: toOgLocale(loc),
    },
    twitter: {
      card: 'summary_large_image',
      title: editorialTitle,
      description,
      images: [ogImage],
    },
  };
}

const PAIR_WIDTH = 1120;
const PAIR_GAP = 24;

/** Einzelbilder bleiben auch im Hochformat überschaubar. Kleine Vorlagen
 * dürfen auf großen Bildschirmen höchstens um ein Fünftel wachsen. */
function SpotPhoto({
  src,
  alt,
  credit,
  creditHref,
  priority = false,
  pairLimit,
}: {
  src: string;
  alt: string;
  credit: string | null | undefined;
  creditHref: string | null;
  priority?: boolean;
  pairLimit?: number;
}) {
  const size = sanityImageSize(src);
  const desktopLimit = pairLimit ?? (size
    ? Math.min(960, Math.round(1120 * size.width / size.height), Math.round(size.width * 1.2))
    : 960);
  return (
    <figure
      className={priority ? styles.cover : styles.figure}
      style={{ '--desktop-limit': `${desktopLimit}px`, '--native-width': size && `${size.width}px` } as CSSProperties}
    >
      {/* Sanity liefert die Grössen selbst (srcSet); ein zweites Umrechnen
          über den Bild-Proxy brächte nichts. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={styles.photo}
        data-spot-hero={priority ? '' : undefined}
        src={src}
        srcSet={sanitySrcSet(src, [400, 480, 640, 720, 768, 828, 864, 960, 1080, 1280, 1440, 1600, 1920, 2400])}
        sizes={`(min-width: 768px) min(${desktopLimit}px, ${pairLimit ? 50 : 100}vw), 100vw`}
        width={size?.width}
        height={size?.height}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
      />
      {credit && (
        <figcaption className={styles.caption}>
          <PhotoCredit text={credit} href={creditHref} className={styles.credit} />
        </figcaption>
      )}
    </figure>
  );
}

export default async function RestaurantPage({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await getRestaurantPageData(slug, locale);
  if (!page) {
    // An old slug 301s to its current page before giving up
    // (lib/seo/legacyRedirects.ts).
    const dest = resolveLegacyRestaurantSlug(slug, await getAllRestaurantsLite());
    if (dest && dest !== slug) {
      permanentRedirect(locale === 'de' ? `/restaurant/${dest}` : `/${locale}/restaurant/${dest}`);
    }
    notFound();
  }
  const { restaurant: r, mustEats, articles, siblings, recommendation } = page;
  const mapHref = restaurantMapHref(r);
  const loc = locale === 'de' ? 'de' : 'en';
  const de = loc === 'de';
  const displayName = normalizeName(r.name);
  const districtName = r.bezirk?.name ?? r.district ?? null;
  const bezirkSlug = r.bezirk?.slug;
  const discovery = (
    <RestaurantDiscovery
      siblings={siblings}
      district={districtName}
      districtSlug={bezirkSlug}
      origin={{ lat: r.lat, lng: r.lng }}
      locale={loc}
    />
  );
  if (r.isOpen === false) {
    return (
      <main className={styles.page} data-page="restaurant">
        <SpotArrival slug={slug} />
        <header className={styles.head}>
          <h1
            className={`et-page-title ${styles.title}`}
            data-punctuated={/[.!?…]$/u.test(displayName.trim()) || undefined}
            style={titleFitStyle(displayName)}
          >
            {displayName}
          </h1>
          <p className={styles.closed}>{closedLabel(loc)}</p>
        </header>
        {discovery}
      </main>
    );
  }
  const category = r.categories?.find(c => c?.slug && c.slug === recommendation?.slug);
  const categoryName = category && localizedCategoryName(category, loc);
  const guideSlug = !articles.length && category && categoryGuideSlugs(category.slug)[0];
  const [initialMustEatData, guide] = await Promise.all([
    getInitialSpotMustEatData(mapHref ? mustEats.map(card => card._id) : []),
    guideSlug ? getGuideTeaser(guideSlug, loc) : null,
  ]);

  const description = pickLocale(r.description, r.descriptionEn, loc) || '';
  const shortDescription = pickLocale(r.shortDescription, r.shortDescriptionEn, loc);
  const tipText = pickLocale(r.tip, r.tipEn, loc);
  const heading = spotTitle(r.name);
  const heroAssetKey = imageAssetKey(r.photo);
  // The hero photo is NOT a gallery item: prepended here, it would show the
  // same picture twice on every spot that has no extra gallery images — header
  // photo, then the identical "gallery".
  const photos = (r.gallery ?? [])
    .filter((img): img is typeof img & { thumb: string; full: string } =>
      Boolean(img?.thumb && img?.full)
    )
    .filter((img) => imageAssetKey(img.full) !== heroAssetKey);
  const first = r.photo ? undefined : photos[0];
  const hero = r.photo || first?.full;
  const galleryImages = first ? photos.slice(1) : photos;
  const heroCreditHref = safeHttpUrl(first ? first.creditUrl : r.photoCreditUrl);
  const photoCredit = first ? first.credit : r.photoCredit;

  const priceLabel = formatPriceLabel(r, loc);
  const menuUrl = restaurantMenuUrl(r);
  const menuLink = menuUrl && (
    <a
      className="et-btn et-btn-sm"
      href={menuUrl}
      target="_blank"
      rel="noopener nofollow noreferrer"
    >
      {de ? 'Speisekarte' : 'Menu'}
    </a>
  );
  const websiteInfo = classifyWebsite(safeHttpUrl(r.website) ?? restaurantInstagramUrl(r.instagramHandle));
  const websiteUrl = websiteInfo?.url !== menuUrl ? websiteInfo?.url : null;
  const otherLocation = otherFileAstoLocation(slug, loc);
  const cuisineLabel = r.cuisineType ? localizedCuisine(r.cuisineType, loc) : null;
  // Beschreibender Alt-Text statt des bloßen Namens — „SOFI" sagt einem
  // Screenreader (und der Bilder-SERP) nichts über das Bild.
  const heroAlt = cuisineLabel
    ? `${displayName} – ${cuisineLabel} in ${districtName ? `Berlin-${districtName}` : 'Berlin'}`
    : displayName;
  const mapLabel = de ? 'Zur Map' : 'On the map';
  const telHref = r.phone ? `tel:${r.phone.replace(/\s+/g, '')}` : null;
  const address = addressLines(r.address).join(', ');
  // Die hervorgehobene Kategorie hat ihren Link direkt bei den Empfehlungen.
  const categoryLinks = new Map<string, string>();
  for (const item of r.categories ?? []) {
    if (item?.slug && item.slug !== category?.slug) {
      categoryLinks.set(item.slug, localizedCategoryName(item, loc) || item.slug);
    }
  }
  const metaParts = [
    districtName &&
      (bezirkSlug ? (
        <MapIntentLink key="district" href={`/bezirk/${bezirkSlug}`}>
          {districtName}
        </MapIntentLink>
      ) : (
        <span key="district">{districtName}</span>
      )),
    cuisineLabel && ![...categoryLinks.values()].includes(cuisineLabel) && <span key="cuisine">{cuisineLabel}</span>,
    ...Array.from(categoryLinks, ([slug, label]) => (
      <Link key={`category-${slug}`} href={`/kategorie/${slug}`} prefetch={false}>{label}</Link>
    )),
    priceLabel && <span key="price">{priceLabel}</span>,
  ].filter(Boolean);

  const flow = buildSpotFlow({
    paragraphs: description.split(/\n\s*\n/),
    hasTip: Boolean(tipText),
    hasMustEats: Boolean(mapHref && mustEats.length),
    imageSizes: galleryImages.map(image => sanityImageSize(image.full)),
  });
  const galleryAlt = (i: number) =>
    galleryImages[i].alt || `${displayName} ${de ? 'Foto' : 'photo'} ${i + 2}`;
  // Jedes fremde Foto braucht seinen Nachweis; eigene stehen ohne. Stammen
  // alle von derselben Quelle, steht er einmal in der Mehrzahl unter dem
  // Aufmacher („Fotos: AVIV 030"); sonst unter jedem Bild.
  const sharedCredit =
    galleryImages.length > 0 &&
    Boolean(photoCredit) &&
    galleryImages.every((img) => img.credit === photoCredit);
  const heroCredit = !shownPhotoCredit(photoCredit)
    ? null
    : sharedCredit
      ? `${de ? 'Fotos' : 'Photos'}: ${photoCredit!.replace(/^(fotos?|photos?):\s*/i, '')}`
      : photoCredit;
  const renderPhoto = (index: number, pairLimit?: number) => {
    const img = galleryImages[index];
    return (
      <SpotPhoto
        key={img._key}
        src={img.full}
        alt={galleryAlt(index)}
        pairLimit={pairLimit}
        credit={sharedCredit ? null : shownPhotoCredit(img.credit)}
        creditHref={safeHttpUrl(img.creditUrl)}
      />
    );
  };

  const renderSection = (block: SpotSection, i: number) => {
    switch (block.kind) {
      case 'text':
        return (
          <p key={i} className={styles.text}>
            {block.text}
          </p>
        );
      case 'tip':
        return (
          <section key={i} className={styles.section} aria-labelledby="spot-tip">
            <h2 id="spot-tip" className={styles.eyebrow}>
              {de ? 'Insider-Tipp' : 'Insider tip'}
            </h2>
            <blockquote className={styles.tip}>
              {de ? `„${tipText}“` : `“${tipText}”`}
            </blockquote>
            {menuLink}
          </section>
        );
      case 'mustEats':
        return mapHref && (
          <MustEatTeaserSection
            key={i}
            mustEats={mustEats}
            initialData={initialMustEatData}
            mapHref={mapHref}
            name={displayName}
            locale={loc}
          />
        );
    }
  };

  const districtsLabel = de ? 'Bezirke' : 'Districts';
  const jsonLd = buildRestaurantJsonLd({
    restaurant: r,
    locale,
    slug,
    description: shortDescription || description || tipText,
    districtsLabel,
  });

  return (
    <>
      <script
        id={`schema-restaurant-${slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <main className={styles.page} data-page="restaurant">
        <SpotArrival slug={slug} />
        <article data-reading-content aria-labelledby="spot-title">
          <header className={styles.head}>
            {districtName && <p className={styles.eyebrow}>Berlin · {districtName}</p>}
            <h1
              id="spot-title"
              className={`et-page-title ${styles.title}`}
              data-punctuated={/[.!?…]$/u.test(displayName.trim()) || undefined}
              style={titleFitStyle(displayName)}
            >
              {heading}
            </h1>
            {shortDescription && <p className={styles.lede}>{shortDescription}</p>}
            {mapHref && (
              <MapIntentLink href={mapHref} rel="nofollow" className="et-btn et-btn-sm">
                <PinIcon />
                {mapLabel}
              </MapIntentLink>
            )}
            {r.isClosed && (
              <p className={styles.closed}>
                {de ? 'Vorübergehend geschlossen' : 'Temporarily closed'}
              </p>
            )}
          </header>

          <div>
            {hero && (
              <SpotPhoto
                src={hero}
                alt={first?.alt || heroAlt}
                credit={heroCredit}
                creditHref={heroCreditHref}
                priority
              />
            )}

            {flow.blocks.map((block, i) => {
              if (block.kind === 'photo') return renderPhoto(block.index);
              if (block.kind !== 'pair') return renderSection(block, i);
              const limit = Math.min((PAIR_WIDTH - PAIR_GAP) / 2, Math.round(block.minWidth * 1.2));
              return (
                <div
                  key={`pair-${i}`}
                  className={styles.pair}
                  style={{
                    '--pair-aspect': block.aspect,
                    '--pair-gap': `${PAIR_GAP}px`,
                    '--pair-width': `${2 * limit + PAIR_GAP}px`,
                  } as CSSProperties}
                  data-photo-group
                >
                  {renderPhoto(block.index, limit)}
                  <div>{block.between.map(renderSection)}</div>
                  {renderPhoto(block.index + 1, limit)}
                </div>
              );
            })}

            <section className={styles.brief} aria-labelledby="spot-facts">
              <h2 id="spot-facts" className={styles.briefTitle}>
                {heading}
              </h2>
              {metaParts.length > 0 && (
                <p className={styles.briefMeta}>
                  {metaParts.flatMap((part, i) =>
                    i === 0
                      ? [part]
                      : [
                          <span key={`dot-${i}`} aria-hidden="true">
                            {'\u00a0· '}
                          </span>,
                          part,
                        ]
                  )}
                </p>
              )}
              {address && (
                <p className={styles.briefAddress}>
                  {mapHref ? (
                    <MapIntentLink href={mapHref} rel="nofollow">
                      {address}
                    </MapIntentLink>
                  ) : address}
                </p>
              )}
              {!r.isClosed && (
                <VisitHours
                  expanded
                  calendar={{ openingHours: r.openingHours, specialOpeningHours: r.specialOpeningHours, isOpen: r.isOpen }}
                  locale={loc}
                />
              )}
              {mapHref && (
                <MapIntentLink href={mapHref} rel="nofollow" className={`et-btn ${styles.mapButton}`}>
                  <PinIcon />
                  {mapLabel}
                </MapIntentLink>
              )}
              {(r.reservationUrl || (!tipText && menuLink) || telHref || websiteUrl) && (
                <div className={styles.buttons}>
                  {r.reservationUrl && (
                    <a
                      className="et-btn et-btn-sm"
                      href={r.reservationUrl}
                      target="_blank"
                      rel="noopener nofollow noreferrer"
                    >
                      {de ? 'Reservieren' : 'Reserve'}
                    </a>
                  )}
                  {!tipText && menuLink}
                  {telHref && (
                    <a className="et-btn et-btn-sm" href={telHref}>
                      {de ? 'Anrufen' : 'Call'}
                    </a>
                  )}
                  {websiteUrl && (
                    <a
                      className="et-btn et-btn-sm"
                      href={websiteUrl}
                      target="_blank"
                      rel="noopener nofollow noreferrer"
                    >
                      {websiteInfo?.kind === 'instagram' ? 'Instagram' : 'Website'}
                    </a>
                  )}
                </div>
              )}
              {otherLocation && (
                <Link
                  href={otherLocation.href}
                  className={`et-btn et-btn-sm ${styles.otherLocation}`}
                >
                  {otherLocation.label}
                </Link>
              )}
            </section>
            {flow.rest.length > 0 && (
              <div className={styles.strip} role="region" aria-label={de ? 'Weitere Fotos' : 'More photos'}>
                {flow.rest.map(index => renderPhoto(index))}
              </div>
            )}
          </div>
        </article>

        {category && categoryName && recommendation && (
          <RestaurantRecommendations
            variant="featured"
            heading={de ? `Noch mehr ${categoryName}` : `More ${categoryName}`}
            spots={recommendation.spots}
            href={`/kategorie/${category.slug}`}
            label={de ? `Alle ${categoryName}-Spots` : `All ${categoryName} spots`}
            locale={loc}
          />
        )}
        <RestaurantArticlesSection articles={articles} guide={guide} locale={loc} />
        {discovery}
      </main>
    </>
  );
}

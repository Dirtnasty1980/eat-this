import { getInitialSpotMustEatData } from '@/lib/must-eat/public-card-data.server';
import type { CSSProperties } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import {
  getRestaurantPageData,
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
import { normalizeName } from '@/lib/normalizeName';
import { buildHreflangAlternates, restaurantRobots, toOgLocale } from '@/lib/seo/metadata';
import { metadataSource } from '@/lib/seo/metadataSource';
import { routing } from '@/i18n/routing';
import { pickLocale, hasEnContent } from '@/lib/i18n/pickLocale';
import {
  addressLines,
  classifyWebsite,
  formatPriceLabel,
} from '@/app/components/map/restaurantDetail.helpers';
import VisitHours from '@/app/components/VisitHours';
import { buildSpotFlow } from '@/lib/spotFlow';
import { sanityImageSize, sanitySrcSet } from '@/lib/sanity-image-presets';
import HeartButton from '@/app/components/HeartButton';
import MustEatTeaserSection from '@/app/components/MustEatTeaserSection';
import RestaurantDiscovery from '@/app/components/RestaurantDiscovery';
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
  return { '--word-fit': `${(100 / (0.62 * longest)).toFixed(2)}cqi` } as CSSProperties;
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

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  // Dieselbe Query wie im Seitenrumpf, damit Next die beiden Aufrufe zu EINER
  // Anfrage dedupliziert. Weicht eine der beiden Stellen ab, kostet die Seite
  // sofort zwei Anfragen statt einer.
  const page = await metadataSource(() => getRestaurantPageData(slug));
  if (!page) return {};
  const r = page.restaurant;
  const loc = locale === 'de' ? 'de' : 'en';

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
  const menuTitle = r.menuUrl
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

/** Ein Foto der Strecke: spaltenbreit und ungeschnitten in seinem eigenen
 *  Format; die Masse kommen aus dem Dateinamen, damit nichts springt. */
function SpotPhoto({
  src,
  alt,
  priority = false,
}: {
  src: string;
  alt: string;
  priority?: boolean;
}) {
  const size = sanityImageSize(src);
  return (
    <div className={styles.photo}>
      {/* Sanity liefert die Grössen selbst (srcSet); ein zweites Umrechnen
          über den Bild-Proxy brächte nichts. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        data-spot-hero={priority ? '' : undefined}
        src={src}
        srcSet={sanitySrcSet(src, [480, 640, 768, 960, 1280, 1600], priority ? 80 : 85)}
        sizes="(max-width: 767px) 100vw, 768px"
        width={size?.width}
        height={size?.height}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
      />
    </div>
  );
}

export default async function RestaurantPage({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await getRestaurantPageData(slug);
  if (!page) {
    // An old slug 301s to its current page before giving up
    // (lib/seo/legacyRedirects.ts).
    const dest = resolveLegacyRestaurantSlug(slug, await getAllRestaurantsLite());
    if (dest && dest !== slug) {
      permanentRedirect(locale === 'de' ? `/restaurant/${dest}` : `/${locale}/restaurant/${dest}`);
    }
    notFound();
  }
  const { restaurant: r, mustEats, articles, siblings } = page;
  const initialMustEatData = await getInitialSpotMustEatData(mustEats.map(card => card._id));

  const loc = locale === 'de' ? 'de' : 'en';
  const de = loc === 'de';

  const description = pickLocale(r.description, r.descriptionEn, loc) || '';
  const shortDescription = pickLocale(r.shortDescription, r.shortDescriptionEn, loc);
  const tipText = pickLocale(r.tip, r.tipEn, loc);
  const displayName = normalizeName(r.name);
  const heroAssetKey = imageAssetKey(r.photo);
  // The hero photo is NOT a gallery item: prepended here, it would show the
  // same picture twice on every spot that has no extra gallery images — header
  // photo, then the identical "gallery".
  const galleryImages = (r.gallery ?? [])
    .filter((img): img is typeof img & { thumb: string; full: string } =>
      Boolean(img?.thumb && img?.full)
    )
    .filter((img) => imageAssetKey(img.full) !== heroAssetKey);
  const heroCreditHref = safeHttpUrl(r.photoCreditUrl);

  const priceLabel = formatPriceLabel(r, loc);
  const websiteInfo = classifyWebsite(r.website);
  const websiteUrl = websiteInfo?.url ?? null;
  const address = r.address;
  const cuisineLabel = r.cuisineType ? localizedCuisine(r.cuisineType, loc) : null;
  const districtName = r.bezirk?.name ?? r.district ?? null;
  const bezirkSlug = r.bezirk?.slug;
  // Beschreibender Alt-Text statt des bloßen Namens — „SOFI" sagt einem
  // Screenreader (und der Bilder-SERP) nichts über das Bild.
  const heroAlt = cuisineLabel
    ? `${displayName} – ${cuisineLabel} in ${districtName ? `Berlin-${districtName}` : 'Berlin'}`
    : displayName;
  // Kategorien sind Discovery-Hubs (Frühstück, Süßes …): der Weg zu ihnen als
  // Eigenschaft des Spots als einfache Textlinks.
  const categoryLinks = (r.categories ?? []).filter(
    (c): c is typeof c & { slug: string; name: string } => Boolean(c?.slug && c?.name)
  );
  // Zur Map führt auf unsere Map, nie zu Google.
  const mapHref = `/map?r=${slug}`;
  // Vorübergehend geschlossen: die Map lässt den Spot weg, `?r=` liefe dort
  // ins Leere — also kein Map-Knopf, dafür der Hinweis bei den Angaben.
  const onMap = r.isClosed !== true;
  const telHref = r.phone ? `tel:${r.phone.replace(/\s+/g, '')}` : null;
  const addressParts = addressLines(address);
  // Die Meta-Zeile unter dem Namen im Steckbrief: Bezirk · Küche · Preis.
  const metaParts = [
    districtName &&
      (bezirkSlug ? (
        <MapIntentLink key="district" href={`/bezirk/${bezirkSlug}`}>
          {districtName}
        </MapIntentLink>
      ) : (
        <span key="district">{districtName}</span>
      )),
    cuisineLabel && <span key="cuisine">{cuisineLabel}</span>,
    priceLabel && <span key="price">{priceLabel}</span>,
  ].filter(Boolean);

  const flow = buildSpotFlow({
    paragraphs: description.split(/\n\s*\n/),
    hasTip: Boolean(tipText),
    hasMustEats: mustEats.length > 0,
    imageCount: galleryImages.length,
    imageSizes: galleryImages.map(image => sanityImageSize(image.full)),
  });
  const galleryAlt = (i: number) =>
    galleryImages[i].alt || `${displayName} ${de ? 'Foto' : 'photo'} ${i + 2}`;
  // Jedes fremde Foto braucht seinen Nachweis; eigene stehen ohne. Stammen
  // alle von derselben Quelle, steht er einmal in der Mehrzahl unter dem
  // Aufmacher („Fotos: AVIV 030"); sonst unter jedem Bild.
  const sharedCredit =
    galleryImages.length > 0 &&
    Boolean(r.photoCredit) &&
    galleryImages.every((img) => img.credit === r.photoCredit);
  const heroCredit = !shownPhotoCredit(r.photoCredit)
    ? null
    : sharedCredit
      ? `${de ? 'Fotos' : 'Photos'}: ${r.photoCredit!.replace(/^(fotos?|photos?):\s*/i, '')}`
      : r.photoCredit;
  const galleryCredit = (i: number) => {
    const img = galleryImages[i];
    const credit = shownPhotoCredit(img.credit);
    if (sharedCredit || !credit) return null;
    return <figcaption className={styles.caption}><PhotoCredit text={credit} href={safeHttpUrl(img.creditUrl)} className={styles.credit} /></figcaption>;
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
        <header className={styles.head}>
          <h1 className={styles.title} style={titleFitStyle(displayName)}>
            {displayName}
          </h1>
          {metaParts.length > 0 && (
            <p className={styles.briefMeta}>
              {metaParts.flatMap((part, i) =>
                i === 0
                  ? [part]
                  : [
                      <span key={`dot-${i}`} aria-hidden="true">
                        ·
                      </span>,
                      part,
                    ]
              )}
            </p>
          )}
          {r.isClosed && (
            <p className={styles.closed}>
              {de ? 'Vorübergehend geschlossen' : 'Temporarily closed'}
            </p>
          )}
          {addressParts.length > 0 && (
            <p className={styles.briefAddress}>{addressParts.join(', ')}</p>
          )}
          {!r.isClosed && (
            <VisitHours
              calendar={{ openingHours: r.openingHours, specialOpeningHours: r.specialOpeningHours, isOpen: r.isOpen }}
              locale={loc}
            />
          )}
          <div className={styles.buttons}>
            {/* nofollow: `mapHref` trägt eine Query, jede Variante würde
                sonst einzeln gecrawlt. */}
            {onMap && (
              <MapIntentLink href={mapHref} rel="nofollow" className={`et-btn ${styles.btn}`}>
                {de ? 'Zur Map' : 'On the map'}
              </MapIntentLink>
            )}
            {r.reservationUrl && (
              <a
                className={`et-btn ${styles.btn}`}
                href={r.reservationUrl}
                target="_blank"
                rel="noopener nofollow noreferrer"
              >
                {de ? 'Reservieren' : 'Reserve'}
              </a>
            )}
            {r.menuUrl && (
              <a
                className={`et-btn ${styles.btn}`}
                href={r.menuUrl}
                target="_blank"
                rel="noopener nofollow noreferrer"
              >
                {de ? 'Speisekarte' : 'Menu'}
              </a>
            )}
            {telHref && (
              <a className={`et-btn et-btn-sm et-btn-text ${styles.btn}`} href={telHref}>
                {de ? 'Anrufen' : 'Call'}
              </a>
            )}
            {websiteUrl && (
              <a
                className={`et-btn et-btn-sm et-btn-text ${styles.btn}`}
                href={websiteUrl}
                target="_blank"
                rel="noopener nofollow noreferrer"
              >
                Website
              </a>
            )}
          </div>
        </header>

        <div className={styles.column}>
          <div data-reading-content>
          {r.photo && (
            <figure className={styles.figure}>
              <SpotPhoto src={r.photo} alt={heroAlt} priority />
              {heroCredit && <figcaption className={styles.caption}>
                <PhotoCredit text={heroCredit} href={heroCreditHref} className={styles.credit} />
              </figcaption>}
            </figure>
          )}

          {shortDescription && <p className={styles.lede}>{shortDescription}</p>}

          {flow.blocks.map((block, i) => {
            switch (block.kind) {
              case 'text':
                return (
                  <p key={i} className={block.short ? styles.short : styles.text}>
                    {block.text}
                  </p>
                );
              case 'tip':
                return (
                  <section key={i} className={styles.section} aria-labelledby="spot-tip">
                    <h2 id="spot-tip" className={styles.sub}>
                      {de ? 'Insider-Tipp' : 'Insider tip'}
                    </h2>
                    <p className={styles.tip}>„{tipText}“</p>
                  </section>
                );
              case 'mustEats':
                return (
                  <MustEatTeaserSection
                    key={i}
                    mustEats={mustEats}
                    initialData={initialMustEatData}
                    name={displayName}
                    locale={loc}
                    classNames={{
                      section: styles.section,
                      heading: styles.sub,
                    }}
                  />
                );
              case 'imageGroup':
                return <div key={i} className={styles.imageGroup} role="region" aria-label={de ? 'Fotostrecke' : 'Photo gallery'} data-photo-group data-count={block.indices.length}>
                  {block.indices.map(index => <figure key={galleryImages[index]._key}>
                    <SpotPhoto src={galleryImages[index].full} alt={galleryAlt(index)} />
                    {galleryCredit(index)}
                  </figure>)}
                </div>;
              case 'image':
                return (
                  <figure key={i} className={styles.figure}>
                    <SpotPhoto
                      src={galleryImages[block.index].full}
                      alt={galleryAlt(block.index)}
                    />
                    {galleryCredit(block.index)}
                  </figure>
                );
            }
          })}

          {/* Weitere Fotos behalten ihr Format und stehen einzeln. */}
          {flow.rest.length > 0 && (
            <ul className={styles.sheet} aria-label={de ? 'Weitere Fotos' : 'More photos'}>
              {flow.rest.map((index) => (
                <li key={galleryImages[index]._key}><figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={galleryImages[index].full}
                    srcSet={sanitySrcSet(galleryImages[index].full, [640, 960, 1600])}
                    sizes="(max-width: 767px) 100vw, 768px"
                    alt={galleryAlt(index)}
                    loading="lazy"
                    decoding="async"
                  />
                  {galleryCredit(index)}
                </figure></li>
              ))}
            </ul>
          )}

          <HeartButton
            restaurantId={r._id}
            name={r.name}
            displayName={displayName}
            slug={slug}
            photo={r.photo ?? undefined}
            district={r.bezirk?.name ?? undefined}
            locale={loc}
          />

          </div>

          <RestaurantArticlesSection
            articles={articles}
            locale={loc}
            classNames={{ section: styles.section, heading: styles.magazineHeading }}
          />
        </div>
        <RestaurantDiscovery
          categories={categoryLinks}
          siblings={siblings}
          district={
            bezirkSlug && r.bezirk?.name ? { slug: bezirkSlug, name: r.bezirk.name } : undefined
          }
          locale={loc}
        />
      </main>
    </>
  );
}

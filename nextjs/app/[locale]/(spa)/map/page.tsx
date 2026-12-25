import type { Metadata, Viewport } from 'next';
import { preconnect, preload } from 'react-dom';
import { cookies } from 'next/headers';
import MapDocument from '@/app/components/map/MapDocument';
import { THEME_KEY } from '@/lib/theme';
import { medianPoint } from '@/lib/map/pitchedFit';
import { overviewAsset, openingPosition, centralOpening, COMPACT_OPENING_MEDIA } from '@/lib/map/cityOverview';
import { setRequestLocale } from 'next-intl/server';
import { OG_CARD_VERSION, SITE_URL } from '@/lib/constants';
import { INDEXABLE_ROBOTS, buildHreflangAlternates, toOgLocale } from '@/lib/seo/metadata';
import { packMapDocument } from '@/lib/map/mapDocument';
import { getInitialAnonMapData } from '@/lib/map/server-initial-map-data';
import { byMustEatsThenName, openFirst } from '@/lib/map/listOrder';
import { berlinNow } from '@/lib/map/openingHours';
import { buildMapJsonLd } from '@/lib/json-ld';
import { LIST_PHOTO_SIZES, listPhotoSources } from '@/lib/map/spotPhoto';
import { INITIAL_LIST_ROWS } from '@/lib/map/listWindow';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAP_INPUT = '/map-input.js?v=20261225a';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Der Title trägt "Berlin Food Map" vorn: das ist die Suchintention, für die
// diese Seite die Landingpage sein soll, und "Karte" allein war für Google ein
// Wort ohne Ort. Das (spa)-Layout hängt über sein `template` " | eat this." an —
// die Marke gehört deshalb NICHT in diesen String.
const TITLE = {
  de: 'Berlin Food Map – Restaurants, Cafés & Bars',
  // EN trägt denselben Head-Term ganz vorn, sagt danach aber etwas anderes:
  // wortgleiche Titles auf zwei hreflang-Varianten melden sich in der Search
  // Console als Duplikat, und Englisch ist bei Berlin-Suchen die Nische mit
  // weniger Konkurrenz — die Zeile darf dort ruhig eigenständig sein. Mit der
  // Marke bleibt sie bei 59 Zeichen, unter Googles Grenze von rund 60.
  en: 'Berlin Food Map – Best Restaurants, Cafés & Bars',
};
const DESCRIPTION = {
  de: 'Entdecke handverlesene Restaurants, Cafés und Bars auf der Eat This Berlin Food Map. Filtere nach Bezirk, Kategorie, Preis und was gerade geöffnet hat.',
  en: 'Hand-picked restaurants, cafés and bars on the Eat This Berlin food map. Filter by district, category, price and what is open right now.',
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === 'en';
  const loc = en ? 'en' : 'de';
  const title = TITLE[loc];
  const description = DESCRIPTION[loc];
  const alternates = buildHreflangAlternates('/map', loc);
  const ogImage = `${SITE_URL}/pics/og-card.png?v=${OG_CARD_VERSION}`;

  return {
    title,
    description,
    // Die Karte ist das Produkt und gehört in den Index. Die Konstante statt
    // eines handgeschriebenen 'index,follow': Sie trägt auch max-image-preview
    // und max-snippet, siehe lib/seo/metadata.ts.
    robots: INDEXABLE_ROBOTS,
    // Der Canonical zeigt immer auf `/map` ohne Query. Die Deep-Links der
    // Katalogseiten (`?r=`, `?bezirk=`, `?cat=`) öffnen dieselbe Seite in einem
    // anderen Zustand, nicht eine andere Seite.
    alternates,
    openGraph: {
      title,
      description,
      url: alternates.canonical,
      type: 'website',
      // Next ersetzt `openGraph` als Ganzes, es merged nicht in das Objekt des
      // Layouts hinein — ohne diese Zeile fiele `og:site_name` auf der
      // Kartenseite ersatzlos weg.
      siteName: 'eat this.',
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: 'eat this. – We tell you what to eat',
        },
      ],
      locale: toOgLocale(loc),
    },
    // Das (spa)-Layout setzt die Twitter-Karte auf die Marken-Texte. Ohne diese
    // Überschreibung würde die Kartenseite dort weiter "Restaurants &
    // Geheimtipps in Berlin" teilen, während og: und <title> längst etwas
    // anderes sagen.
    twitter: { title, description, images: [ogImage] },
  };
}

export async function generateViewport({ params }: PageProps): Promise<Viewport> {
  await params;
  return {
    /* Override the root ink theme on the map. Its phone list/detail deliberately
       scrolls beneath Safari's translucent browser chrome, so a fixed theme
       color would replace those live page pixels after a full reload. */
    themeColor: null,
  };
}

export default async function MapPage({ params, searchParams }: PageProps) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  // The preload scanner can fetch the exact artwork while CSS and JS download.
  // One small native pin is a real navigation target before hydration.
  const palette = (await cookies()).get(THEME_KEY)?.value === 'dark' ? 'dark' : 'light';
  const requestedRestaurantSlug = Array.isArray(query.r) ? query.r[0] : query.r;
  // The streamed response can send its headers before the catalogue resolves.
  // Reserve the city tile now. Deep links first need their destination validated.
  const centerTile = overviewAsset(palette, '2200-1343.webp');
  const preloadCenter = () => preload(centerTile, {
    as: 'image', media: COMPACT_OPENING_MEDIA, fetchPriority: 'high',
  });
  if (!requestedRestaurantSlug) preloadCenter();
  const earlySearch = !requestedRestaurantSlug && !['me', 'q', 'cat', 'bezirk', 'price', 'open', 'saved']
    .some(key => key in query);
  if (earlySearch) preload(MAP_INPUT, { as: 'script', fetchPriority: 'high' });
  preload(overviewAsset(palette, 'opening.webp'), { as: 'image', media: 'not all and (max-width: 599px)', fetchPriority: 'high' });
  /* The basemap tiles (MapCanvas: OpenFreeMap). The map canvas is a lazy
     chunk, so without this the tile host's DNS + TLS only start once
     MapLibre has loaded and asks for its first tile. */
  preconnect('https://tiles.openfreemap.org', { crossOrigin: 'anonymous' });

  const initialMapData = await getInitialAnonMapData();
  const initialRestaurantSlug = requestedRestaurantSlug
    ? (initialMapData.restaurants.find((restaurant) => restaurant.slug === requestedRestaurantSlug)
        ?.slug ?? null)
    : null;

  const requestedCard = Array.isArray(query.me) ? query.me[0] : query.me;
  const initialMustEatId = !initialRestaurantSlug && requestedCard
    ? initialMapData.mustEats.find(card => card._id === requestedCard)?._id ?? null
    : null;
  const hasDetail = Boolean(initialRestaurantSlug || initialMustEatId);

  const center = medianPoint(initialMapData.restaurants);
  const compact = !hasDetail && center && centralOpening(openingPosition(center));
  if (compact) {
    // The compact preview paints this tile over the artwork before Leaflet loads.
    if (requestedRestaurantSlug) preloadCenter();
    preload(overviewAsset(palette, 'opening-compact.webp'), { as: 'image', media: COMPACT_OPENING_MEDIA, fetchPriority: 'low' });
  }
  preload(overviewAsset(palette, 'opening-phone.webp'), {
    as: 'image', fetchPriority: 'high',
    media: compact ? '(430px < width <= 599px)' : '(max-width: 599px)',
  });

  const loc = locale === 'en' ? 'en' : 'de';
  // Genau die Zeilen, die im ausgelieferten HTML stehen: dieselbe Menge und
  // dieselbe Reihenfolge, aus der `useMapFilters` ohne Standort und ohne Filter
  // startet, auf `INITIAL_LIST_ROWS` geschnitten wie RestaurantList selbst.
  // Geöffnet zuerst, nach der Uhrzeit dieses Renderns — dieselbe, die
  // MapSection als `renderedAt` bekommt (siehe openFirst).
  const renderedAt = Date.now();
  const listedRestaurants = openFirst(
    [...initialMapData.restaurants].sort(byMustEatsThenName),
    berlinNow(new Date(renderedAt))
  ).slice(0, INITIAL_LIST_ROWS);
  // The desktop panel shows its first photo immediately. On phones the map
  // occupies the opening viewport and the visible list photo loads from its img.
  const photo = listedRestaurants[0]?.photo;
  if (photo && !initialRestaurantSlug && !query.me) {
    const thumbnail = listPhotoSources(photo);
    preload(thumbnail.src, {
      as: 'image',
      imageSrcSet: thumbnail.srcSet,
      imageSizes: LIST_PHOTO_SIZES,
      media: '(min-width: 1024px)',
      fetchPriority: 'high',
    });
  }
  const jsonLd = buildMapJsonLd({
    locale: loc,
    listName:
      loc === 'de' ? 'Restaurants auf der Berlin Food Map' : 'Restaurants on the Berlin food map',
    restaurants: listedRestaurants,
  });

  return (
    <>
      {/* React hoists these into the HTML head, including on hosts that strip Link headers. */}
      {compact && (
        <link rel="preload" as="image" href={centerTile} media={COMPACT_OPENING_MEDIA} fetchPriority="high" />
      )}
      <script
        id={`schema-map-${loc}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      {!initialRestaurantSlug && !query.me && (
        <script async fetchPriority="high" src={MAP_INPUT} />
      )}
      <MapDocument
        isActive
        earlySearch={earlySearch}
        initialTheme={palette}
        initialMapData={packMapDocument(initialMapData, { deferredSearch: !earlySearch && !query.q })}
        renderedAt={renderedAt}
        initialRestaurantSlug={initialRestaurantSlug}
        initialMustEatId={initialMustEatId}
      />
    </>
  );
}

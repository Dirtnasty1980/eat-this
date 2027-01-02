import type { CoverData } from './magazineCover';
export interface OpeningHourSlot {
  days: string;
  hours: string;
}

export interface SpecialOpeningHours {
  from: string;
  through?: string | null;
  hours: string;
}

interface RestaurantSeo {
  preferSearchTitleDe?: boolean;
  metaTitle?: string;
  metaTitleEn?: string;
  metaDescription?: string;
  metaDescriptionEn?: string;
  noIndex?: boolean;
}

export interface CategoryRef {
  _id?: string;
  slug: string;
  /** DE label (e.g. "Café", "Frühstück"). Pre-migration: the raw legacy string. */
  name: string;
  /** EN label (e.g. "Coffee", "Breakfast"). Pre-migration: null. */
  nameEn?: string;
  /** Optional DE blurb for hub/SEO copy. */
  description?: string;
  /** Optional EN blurb for hub/SEO copy. */
  descriptionEn?: string;
}

interface PriceRange {
  min?: number;
  max?: number;
  currency?: string;
}

interface RestaurantGalleryImage {
  _key: string;
  thumb?: string;
  full?: string;
  alt?: string;
  credit?: string;
  creditUrl?: string;
}

export interface Restaurant {
  _id: string;
  name: string;
  slug: string;
  /** false bedeutet dauerhaft geschlossen. */
  isOpen?: boolean;
  /** Vorübergehend geschlossen, zum Beispiel in der Winterpause. */
  isClosed?: boolean;
  district?: string;
  cuisineType?: string;
  address?: string;
  categories?: CategoryRef[];
  priceRange?: PriceRange;
  lat: number;
  lng: number;
  phone?: string;
  website?: string;
  menuUrl?: string;
  instagramHandle?: string;
  reservationUrl?: string;
  openingHours?: OpeningHourSlot[];
  specialOpeningHours?: SpecialOpeningHours[] | null;
  tip?: string;
  tipEn?: string;
  shortDescription?: string;
  shortDescriptionEn?: string;
  description?: string;
  descriptionEn?: string;
  photo?: string;
  photoCredit?: string;
  photoCreditUrl?: string;
  gallery?: RestaurantGalleryImage[];
  seo?: RestaurantSeo;
  bezirk?: { _id: string; name: string; slug?: string };
}

interface NewsArticleSeo {
  metaTitle?: string;
  metaTitleEn?: string;
  metaDescription?: string;
  metaDescriptionEn?: string;
  noIndex?: boolean;
}

export type PortableTextBlock = { _type: string; _key?: string } & Record<string, unknown>;

// Inline Must-Eat teaser embedded in article Portable Text. Public article
// queries resolve only safe restaurant metadata; premium dish fields stay in
// the private store.
export interface MustEatCardBlock {
  _type: 'mustEatCard';
  _key?: string;
  mustEatId?: string;
  restaurantName?: string;
  restaurantSlug?: string;
  district?: string;
  cuisineType?: string;
  restaurantPhoto?: string;
}

export type ArticleSpotPhoto = Pick<ArticleImageBlock, 'imageUrl' | 'alt' | 'credit' | 'creditUrl'>;

// Inline "Spot" block embedded in article Portable Text — references a
// restaurant directly (no mustEat needed). Resolved in articleBySlugQuery;
// renders an image card and feeds the "Spots im Artikel" grid / spotrail.
export interface SpotCardBlock {
  _type: 'spotCard';
  priceRange?: PriceRange;
  _key?: string;
  restaurantName?: string;
  restaurantSlug?: string;
  district?: string;
  cuisineType?: string;
  restaurantGallery?: ArticleSpotPhoto[];
  restaurantPhoto?: string;
}

// Verweis auf einen anderen Artikel im Text. Die Abfrage löst nur den Slug
// auf; Titel, Bild und Cover kommen aus der Artikelliste, die die Seite
// ohnehin für „Weitere Ausgaben“ lädt.
export interface ArticleCardBlock {
  _type: 'articleCard';
  _key?: string;
  articleSlug?: string;
}

// Inline editorial photo embedded in article Portable Text. The URL and
// dimensions are resolved in articleBySlugQuery (articleImage preset).
export interface ArticleImageBlock {
  _type: 'image';
  _key?: string;
  alt?: string;
  caption?: string;
  /** Foto-Nachweis, z. B. „Foto: Eat This“ (eigene Fotos zeigt die Seite ohne Nachweis). */
  credit?: string;
  creditUrl?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
}

export interface NewsArticle {
  _id: string;
  slug: string;
  title: string;
  titleEn?: string;
  titleDe?: string;
  category?: string;
  categoryLabel?: string;
  categoryLabelDe?: string;
  date: string;
  /** Tag der letzten inhaltlichen Überarbeitung, von der Redaktion gesetzt. */
  revised?: string;
  imageUrl?: string;
  alt?: string;
  /** Foto-Nachweis des Aufmachers. */
  credit?: string;
  creditUrl?: string;
  excerpt?: string;
  excerptDe?: string;
  previewExcerpt?: string;
  previewExcerptDe?: string;
  /** Das Heft-Cover, siehe lib/magazineCover.ts. */
  cover?: CoverData | null;
  content?: PortableTextBlock[];
  contentDe?: PortableTextBlock[];
  /** Must Eats, die nicht automatisch in den Text kommen (Studio: „Must Eats im Artikel“). */
  hiddenMustEats?: string[];
  seo?: NewsArticleSeo;
}

/** Magazinbeitrag zu einem Restaurant auf der Spot-Seite und der Map. */
export interface RestaurantArticleCard {
  _id: string;
  slug: string;
  title: string;
  titleDe?: string;
  categoryLabel?: string;
  categoryLabelDe?: string;
  date?: string;
  imageUrl?: string;
  alt?: string;
  /** Ausgabe im Heft-Archiv, die älteste ist 1 (wie auf /news). */
  issue?: number;
  /** Look und Freisteller des Hefts. */
  cover?: CoverData | null;
}

export interface StaticPageDoc {
  slug: string;
  title: string;
  body?: PortableTextBlock[];
}

interface BezirkSeo {
  metaTitle?: string;
  metaTitleEn?: string;
  metaDescription?: string;
  metaDescriptionEn?: string;
  noIndex?: boolean;
}

export interface BezirkDoc {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  descriptionEn?: string;
  seo?: BezirkSeo;
  /** Curated restaurant slugs in editorial order. */
  topSpots?: string[];
}

/** Names and counts used by the district overview and static route list. */
export interface BezirkWithStats extends Pick<BezirkDoc, '_id' | 'name' | 'slug'> {
  restaurantCount?: number;
}

export interface RestaurantCard {
  mustEatCount?: number;
  _id: string;
  name: string;
  slug: string;
  district?: string;
  /** Only projected by restaurantsByCategoryQuery (district hub doesn't need it). */
  bezirk?: { name: string };
  priceRange?: PriceRange;
  cuisineType?: string;
  shortDescription?: string;
  shortDescriptionEn?: string;
  tip?: string;
  tipEn?: string;
  photo?: string;
}

export type RestaurantRecommendation = Pick<
  RestaurantCard, '_id' | 'name' | 'slug' | 'district' | 'cuisineType' | 'priceRange' | 'photo'
  | 'shortDescription' | 'shortDescriptionEn'
> & { mustEatCount: number };

export interface MapRestaurant {
  _id: string;
  _createdAt: string;
  name: string;
  slug: string;
  district?: string;
  bezirk?: { name: string; slug?: string };
  address?: string;
  /** Platz für nachgeladene Inhalte im Spot-Detail. */
  hasVisitLinks?: boolean;
  hasContact?: boolean;
  hasGallery?: boolean;
  /** Kompakte Suchwörter aus den öffentlichen DE/EN-Spot-Texten. */
  searchText?: string;
  categoryTips?: { slug: string; de?: string; en?: string; eveningWindow?: true }[] | null;
  categories?: CategoryRef[];
  cuisineType?: string;
  priceRange?: PriceRange;
  phone?: string;
  lat: number;
  lng: number;
  googlePlaceId?: string | null;
  website?: string;
  menuUrl?: string;
  instagramHandle?: string;
  reservationUrl?: string;
  openingHours?: OpeningHourSlot[];
  specialOpeningHours?: SpecialOpeningHours[] | null;
  tip?: string;
  tipEn?: string;
  shortDescription?: string;
  shortDescriptionEn?: string;
  description?: string;
  descriptionEn?: string;
  photo?: string;
  photoCredit?: string;
  photoCreditUrl?: string;
  mustEatCount: number;
}

export interface MapMustEat {
  _id: string;
  /** Gesammelte Karte eines dauerhaft geschlossenen Spots. */
  archived?: true;
  /** Immutable private content selected by the published Sanity document. */
  cardVersion?: string;
  /** Public spot copy for the catalogue, when a card is face-up. */
  orderTip?: string | null;
  orderTipEn?: string | null;
  // dish/image/description/price are the paid content: the server strips them
  // for covered (face-down) cards (see lib/map/stripCoveredMustEats.ts), so
  // they're only present when the card is face-up for this viewer.
  dish?: string;
  description?: string;
  descriptionEn?: string;
  price?: string;
  image?: string;
  order?: number;
  restaurant: {
    _id: string;
    name: string;
    slug: string;
    lat: number;
    lng: number;
    district?: string;
    address?: string;
    photo?: string;
  };
  revealedForAnon?: boolean;
  /** Public example selected on its Sanity category. */
  previewCategory?: string;
}

/** Map category filter: 'All' or a category slug from Sanity. */
export type MapCategory = 'All' | string;

export interface OpenStatus {
  isOpen: boolean;
  label: string;
  minutesUntilChange: number | null;
  /**
   * Uhrzeit des nächsten Wechsels („12:00") — Schließzeit, wenn offen, sonst
   * die nächste Öffnungszeit. Null, wenn gar keine Zeit ermittelbar war.
   * Chips bauen ihre Kurzform daraus, statt sie aus `label` zurückzuparsen.
   */
  changeAt: string | null;
  /**
   * Ausgeschriebener Wochentag der nächsten Öffnung — nur gesetzt, wenn sie
   * nicht mehr heute ist. Steht schon in `label`; separat, damit die Kurzform
   * ihn nicht verliert.
   */
  nextOpenDay: string | null;
}

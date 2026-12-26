'use client';
import type { OpeningCatalogue } from '@/lib/map/openingSearch';
import { afterOpeningPaint } from './afterOpeningPaint';
import { type CSSProperties, memo, useEffect, useMemo, useRef, useState } from 'react';
import type { MapRestaurant, MapMustEat, OpenStatus } from '@/lib/types';
import {
  getOpenStatus,
  resolvePeek,
  type UserLocation,
  type Peek,
} from '@/lib/map';
import { useTranslation } from '@/lib/i18n';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { normalizeName } from '@/lib/normalizeName';
import sanityImageLoader from '@/lib/sanityImageLoader';
import { detailPhotoSources } from '@/lib/map/spotPhoto';
import { prefetchRestaurantDetail, useCachedRestaurantDetail } from '@/lib/map/useRestaurantDetail';
import { rememberedSpotPhotoIndex, rememberSpotPhoto, spotGallery } from '@/lib/map/spotGallery';
import { DAY_LABELS } from '@/lib/map/openingHours';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import { limitMapPhotos } from '@/lib/map/canWarmMap';
import { isPhoneViewport } from '@/lib/map/viewport';
import { useInkSafeLeading } from '@/lib/dom/inkSafeLeading';
import { formatMapPriceLabel } from './restaurantDetail.helpers';
import MapListEmpty from './MapListEmpty';
import RestaurantHero from './RestaurantHero';
import hero from './RestaurantHero.module.css';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import { usePhotoRail } from './usePhotoRail';
import styles from './RestaurantList.module.css';

// A stationary phone only needs the first few photos. Once the list moves,
// a quick flick can outrun the CDN, so keep four screens ready ahead.
const PHONE_START_LEAD_PX = 320;
const PHOTO_LEAD_PX = 3200;

function photoLead(full: boolean) {
  if (full || !isPhoneViewport()) return PHOTO_LEAD_PX;
  return limitMapPhotos() ? 0 : PHONE_START_LEAD_PX;
}
// Native lazy-loading still fetches several phone screens ahead. Desktop's
// visible rows get their real source in the server HTML; smaller screens start with
// the visible row, then the observer supplies the rest.
const EMPTY_PHOTO = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

interface ItemProps {
  restaurant: MapRestaurant;
  peek: Peek;
  /** Browser time, populated only after hydration. Keeping the SSR value null
   *  prevents Cloud Run's UTC clock and the visitor's local timezone from
   *  producing different opening-status markup during hydration. */
  now: Date | null;
  /** First row only: it is visible at the sheet's resting stop, so its photo
   *  is the LCP candidate and must not be lazy. */
  priority?: boolean;
  fullPhotoLead: boolean;
}

// `resolvePeek` returns a fresh object per render, so the memo comparison
// checks it by value — everything else is identity-stable from the parent.
function peekEqual(a: Peek, b: Peek): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind !== 'open' || b.kind !== 'open' || a.image === b.image;
}

const Item = memo(
  function Item({ restaurant, peek, now, priority, fullPhotoLead }: ItemProps) {
    const { t, lang } = useTranslation();
    const loc = lang === 'de' ? 'de' : 'en';
    const statusLabels = {
      open: t('map.open'),
      closed: t('map.closed'),
      opens: t('map.opens'),
      closes: t('map.closes'),
      unitH: t('map.unitsH'),
      unitMin: t('map.unitsMin'),
      // Die Tageskürzel haben in `translations.map` kein Gegenstück — sie
      // stehen beim Öffnungszeiten-Code (direkt importiert, nicht über den
      // Barrel: eine Konstante, die kein Test stubben will), damit der
      // Zustandstext dieselben Wörter nennt wie Map-Sheet, Spot-Seite und Remy.
      days: DAY_LABELS[loc],
    };
    const status: OpenStatus | null =
      now && (restaurant.openingHours?.length || restaurant.specialOpeningHours?.length)
        ? getOpenStatus(restaurant, now, statusLabels)
        : null;

    const district = restaurant.bezirk?.name ?? restaurant.district ?? null;

    // The cuisine, as on the detail sheet — the categories are what the filter
    // above the list already says.
    const cuisine = restaurant.cuisineType ? localizedCuisine(restaurant.cuisineType, loc) : null;
    const price = formatMapPriceLabel(restaurant, loc);
    const meta = [district, cuisine, price].filter(Boolean);
    const [statusMain] = status?.label ? status.label.split(' · ') : [];
    const displayName = normalizeName(restaurant.name);
    const nameRef = useRef<HTMLHeadingElement>(null);
    useInkSafeLeading(nameRef, displayName);

    // Warm the on-demand detail fields once a card scrolls near the viewport —
    // by the time the user taps it, the story text is already cached and the
    // detail opens complete (no skeleton).
    const cardRef = useRef<HTMLButtonElement>(null);
    /* Preload photos ahead of the viewport.
       The first row has real sources in the server HTML. Other rows start
       with desktop-only sources, keeping offscreen sheet photos out of the
       initial download. On phones, distant rows release their decoded photos
       to bound memory; their fixed aspect ratio preserves the list layout.
       Desktop keeps loaded photos because its panel clips the observer.
       `null` preserves the responsive server markup until observation starts. */
    const [photoNear, setPhotoNear] = useState<boolean | null>(priority ? true : null);
    useEffect(() => {
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') return;
      const lead = photoLead(fullPhotoLead);
      const io = new IntersectionObserver(
        (entries) => {
          const near = entries[entries.length - 1].isIntersecting;
          if (near || isPhoneViewport()) setPhotoNear(near);
        },
        { rootMargin: `${lead}px 0px` }
      );
      io.observe(el);
      return () => io.disconnect();
    }, [fullPhotoLead]);
    const [detailNear, setDetailNear] = useState(false);
    useEffect(() => {
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') return;
      let cancel: (() => void) | undefined;
      const io = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        io.disconnect();
        cancel = afterOpeningPaint(() => {
          prefetchRestaurantDetail(restaurant.slug);
          setDetailNear(true);
        });
      }, { rootMargin: '300px 0px' });
      io.observe(el);
      return () => { cancel?.(); io.disconnect(); };
    }, [restaurant.slug]);

    /* Die Fotos lassen sich schon in der Liste durchwischen, wie im Detail
       (dieselbe Mechanik: usePhotoRail). Die Galerie kommt mit dem
       Detail-Vorabruf oben — die Karte liest nur, was der Cache schon hat,
       statt pro Zeile selbst zu laden. Bis dahin ist es ein Foto, dann
       wachsen rechts die übrigen an, ohne dass sich sichtbar etwas bewegt. */
    const detail = useCachedRestaurantDetail(restaurant.slug);
    const photos = useMemo(
      () =>
        spotGallery(
          restaurant.photo
            ? { _key: 'hero', thumb: restaurant.photo, full: restaurant.photo }
            : null,
          detail?.gallery,
          { trustHero: true }
        ),
      [restaurant.photo, detail?.gallery]
    );
    const thumbnails = useMemo(() => photos.map(photo => detailPhotoSources(photo.full)), [photos]);
    const { railRef, page, handlers } = usePhotoRail(photos.length, {
      touchDrag: true,
      // Zurück aus dem Detail steht die Karte auf dem Foto, das dort zuletzt
      // zu sehen war — und das Detail öffnet auf dem aus der Liste.
      startPage: rememberedSpotPhotoIndex(restaurant.slug, photos),
      onPage: (next) => rememberSpotPhoto(restaurant.slug, photos[next]),
    });

    return (
      <button
        type="submit"
        ref={cardRef}
        role="button"
        className={styles.rcard}
        data-paper={!photos.length || undefined}
        onPointerEnter={loadMapSheetDetail}
        onPointerDown={loadMapSheetDetail}
        onFocus={loadMapSheetDetail}
      >
        {/* Real <img> instead of a CSS background so the browser can natively
          lazy-load off-screen card photos (backgrounds always fetch eagerly). */}
        <div className={styles.rcardImg}>
          {photos.length > 0 && (
            /* Der Streifen ist Schmuck: Fingerwischen blättert, alle Fotos
               stehen auch im Detail, das die Karte öffnet. Ohne `aria-hidden`
               wäre er ein Scroll-Bereich ohne Tastaturzugang. */
            <div ref={railRef} className={styles.rcardPhotos} aria-hidden="true" {...handlers}>
              {photos.map((img, index) => (
                /* Far away the slots stay, empty: the rail keeps its width
                   and the photo the user had swiped to. */
                <span key={img._key} className={styles.rcardPhoto}>
                  {photoNear !== false && (
                    <picture>
                      {photoNear === null && (
                        <source
                          media="(min-width: 1024px)"
                          srcSet={thumbnails[index].srcSet}
                          sizes={thumbnails[index].sizes}
                        />
                      )}
                      <img
                        src={photoNear === null ? EMPTY_PHOTO : thumbnails[index].src}
                        srcSet={photoNear === null ? undefined : thumbnails[index].srcSet}
                        sizes={thumbnails[index].sizes}
                        // Keep the first photo eager. The desktop panel promotes it via
                        // its media-specific preload, the phone loads the map first.
                        fetchPriority={priority && index === 0 ? 'low' : undefined}
                        alt=""
                        /* Das Nachbarfoto muss schon da sein, wenn der Finger es
                         hereinzieht — `lazy` lädt im Querstreifen erst, wenn es
                         sichtbar wird. Aber erst, wenn die Karte wirklich nah
                         ist (300px, der Detail-Vorlauf), nicht beim weiten
                         Foto-Vorlauf: sonst holt jede Karte zwei Fotos, auch die,
                         an denen man nur vorbeiscrollt. */
                        loading={
                          (index === 0 ? photoNear : detailNear && Math.abs(index - page) <= 1)
                            ? 'eager'
                            : 'lazy'
                        }
                        decoding="async"
                        draggable={false}
                      />
                    </picture>
                  )}
                  {!priority && (
                    <noscript>
                      <img
                        src={thumbnails[index].src}
                        srcSet={thumbnails[index].srcSet}
                        sizes={thumbnails[index].sizes}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                    </noscript>
                  )}
                </span>
              ))}
            </div>
          )}
          {photos.length > 1 && (
            <span className={styles.rcardDots} aria-hidden="true">
              {photos.map((img, index) => (
                <span
                  key={img._key}
                  className={index === page ? styles.rcardDotOn : styles.rcardDot}
                />
              ))}
            </span>
          )}
        </div>

        <div className={styles.rcardBody}>
          <h2
            ref={nameRef}
            className={styles.rcardName}
            style={{ '--name-length': Math.max(1, displayName.length) } as CSSProperties}
          >
            {displayName}
          </h2>
          {meta.length > 0 && (
            <p className={styles.rcardMeta}>
              {meta.map((value, i) => <span key={i}>{value}</span>)}
            </p>
          )}
        </div>

        {statusMain && (
          <span
            className={`et-label ${status?.isOpen ? 'et-label-open et-label-tape' : 'et-label-closed'} ${styles.openPill}`}
          >
            {statusMain}
          </span>
        )}

        {peek.kind !== 'none' && (
          <span className={styles.mustPeek}>
            <img
              src={
                peek.kind === 'open'
                  ? sanityImageLoader({ src: peek.image, width: 180 })
                  : '/pics/card-back-sm.webp?v=20261028'
              }
              alt={peek.kind === 'covered' ? t('mustEats.covered') : t('mustEats.revealed')}
              fetchPriority="low"
              loading="eager"
              decoding="async"
              draggable={false}
            />
            <em className="et-label-must-eat">Must Eat.</em>
          </span>
        )}
      </button>
    );
  },
  (prev, next) =>
    prev.restaurant === next.restaurant &&
    prev.now === next.now &&
    prev.priority === next.priority &&
    prev.fullPhotoLead === next.fullPhotoLead &&
    peekEqual(prev.peek, next.peek)
);

interface RestaurantListProps {
  restaurants: MapRestaurant[];
  userLocation: UserLocation | null;
  selectedId: string | null;
  onSelect: (r: MapRestaurant) => void;
  primaryMustEats: Map<string, MapMustEat>;
  searchCards?: MapMustEat[];
  unlockedIds: Set<string>;
  revealedMustEatIds: Set<string>;
  onResetFilters?: () => void;
  onClearSearch?: () => void;
  /** Die laufende Suchanfrage. Nur fuer den Leerzustand: der nennt sie beim
   *  Namen, statt pauschal „nichts gefunden" zu sagen. */
  searchQuery?: string;
  /** Hält ein Chip einen Wert? Nur fuer den Leerzustand. */
  filtersActive?: boolean;
  /**
   * Obergrenze der gerenderten Zeilen. Der Stand liegt im Elternteil
   * (MapSectionBody), weil ein Sprung ins Detail diese Liste aushängt.
   */
  visibleRows: number;
  /** Die letzte gerenderte Zeile kommt in Sichtweite. */
  onNeedMoreRows: () => void;
}

export default function RestaurantList({
  restaurants,
  selectedId,
  onSelect,
  primaryMustEats,
  searchCards,
  unlockedIds,
  revealedMustEatIds,
  onResetFilters,
  onClearSearch,
  searchQuery,
  filtersActive,
  visibleRows,
  onNeedMoreRows,
}: RestaurantListProps) {
  const { t, lang } = useTranslation();
  const [fullPhotoLead, setFullPhotoLead] = useState(selectedId !== null);
  useEffect(() => {
    if (fullPhotoLead || !isPhoneViewport()) return;
    const expand = () => setFullPhotoLead(true);
    window.addEventListener('scroll', expand, { once: true, passive: true });
    return () => window.removeEventListener('scroll', expand);
  }, [fullPhotoLead]);

  const now = useBerlinMinute();

  /* Die Auswahl zählt immer ins Budget — ein von der Karte angetippter Spot
     muss als Zeile existieren, auch wenn er weit unten liegt, und nach dem
     Schließen scrollt die Liste genau dorthin zurück. */
  const selectedIndex = selectedId ? restaurants.findIndex((r) => r._id === selectedId) : -1;
  const budget = Math.max(visibleRows, selectedIndex + 1);
  const rows = restaurants.slice(0, budget);
  const hasMoreRows = rows.length < restaurants.length;

  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onNeedMoreRows();
      },
      // A resting phone needs only the initial rows. On first scroll, expand
      // the window ahead of fast swipes, just like the photo observers.
      { rootMargin: `${photoLead(fullPhotoLead)}px 0px` }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [onNeedMoreRows, hasMoreRows, budget, fullPhotoLead]);

  /* Nichts gefunden — und weil die Liste den ganzen Katalog führt, heißt das
     wirklich nichts. Keine Zahl zu nennen, kein Angebot zu machen: der Filter
     ist schlicht zu eng. */
  if (restaurants.length === 0)
    return (
      <MapListEmpty
        query={searchQuery}
        filtersActive={filtersActive}
        onResetFilters={onResetFilters}
        onClearSearch={onClearSearch}
      />
    );

  return (
    <>
      {rows.map((r, index) => (
        /* data-list-row: how MapSection finds a row again — closing a detail
             scrolls the list to the spot it was showing. */
        <form key={r._id} className={styles.rcardSlot} data-list-row={r._id} data-list-slug={r.slug} suppressHydrationWarning
          action={() => onSelect(r)}>
          <Item
            restaurant={r}
            /* The first row peeks above the resting sheet edge. Its photo
               has real responsive sources in the opening HTML. */
            priority={index === 0}
            fullPhotoLead={fullPhotoLead}
            now={now}
            // Beide Sets werden gebraucht: bei Anon-Nutzern enthält `unlockedIds` die
            // pre-revealed Must-Eat-IDs NICHT, daher prüft `resolvePeek` `revealedMustEatIds`
            // separat. Bei eingeloggten Nutzern ist `revealedMustEatIds` leer — harmloser No-op.
            peek={resolvePeek(primaryMustEats.get(r._id), unlockedIds, revealedMustEatIds)}
          />
        </form>
      ))}
      {searchCards && <template data-opening-templates="">
        {typeof window === 'undefined' && <>
          <RestaurantHero restaurant={restaurants[0]} locale={lang} closeTarget="list" onClose={() => {}} />
          <MapListEmpty query="__query__" onClearSearch={onClearSearch} />
          <MapListEmpty query="__query__" filtersActive onResetFilters={onResetFilters} />
          <MapListEmpty filtersActive onResetFilters={onResetFilters} />
          {/* Inert JSON avoids HTML entity expansion for the entire catalogue. */}
          <script type="application/json" data-opening-catalogue="" dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              // Keep the search projection column-oriented like the map document.
              // Repeated categories and districts then fit in the compression window.
              columns: {
                _id: restaurants.map(r => r._id),
                slug: restaurants.map(r => r.slug),
                name: restaurants.map(r => r.name),
                district: restaurants.map(r => r.district),
                bezirk: restaurants.map(r => r.bezirk),
                categories: restaurants.map(r => r.categories),
                address: restaurants.map(r => r.address),
                cuisineType: restaurants.map(r => r.cuisineType),
                searchText: restaurants.map(r => r.searchText),
                photo: restaurants.map(r => r.photo),
                priceRange: restaurants.map(r => r.priceRange),
                peek: restaurants.map(r => resolvePeek(primaryMustEats.get(r._id), unlockedIds, revealedMustEatIds)),
              },
              dishes: searchCards.filter(c => c.dish).map(c => ({ restaurant: { _id: c.restaurant._id }, dish: c.dish })),
              style: {
                preview: hero.rdHeroPreview, heroMeta: hero.meta,
                slot: styles.rcardSlot, card: styles.rcard, image: styles.rcardImg, photos: styles.rcardPhotos,
                photo: styles.rcardPhoto, body: styles.rcardBody, name: styles.rcardName, meta: styles.rcardMeta,
                peek: styles.mustPeek, covered: t('mustEats.covered'), revealed: t('mustEats.revealed'),
              },
            } satisfies OpeningCatalogue).replace(/</g, '\\u003c'),
          }} />
        </>}
      </template>}
      <div style={{ display: 'contents' }} data-first-results="" suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: '' }} />
      {/* Messpunkt, keine Zeile: kommt er in Sichtweite, rendert die Liste die
          nächsten Karten. */}
      {hasMoreRows && <div ref={sentinelRef} className={styles.moreSentinel} aria-hidden="true" />}
    </>
  );
}

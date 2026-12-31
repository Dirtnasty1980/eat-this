'use client';
import type { SearchAlternatives } from '@/lib/map/spotSearch';
import { alternativeLabel, detailCloseLabel } from '@/lib/map/searchPresentation';
import type { FilterRecovery } from '@/lib/map/filterRecovery';
import type { OpeningCatalogue } from '@/lib/map/openingSearch';
import { afterOpeningPaint } from './afterOpeningPaint';
import { type CSSProperties, memo, useEffect, useMemo, useRef, useState } from 'react';
import { preload } from 'react-dom';
import type { MapRestaurant, MapMustEat } from '@/lib/types';
import {
  resolvePeek,
  type UserLocation,
  type Peek,
} from '@/lib/map';
import { useTranslation } from '@/lib/i18n';
import { mapCardThumbnail } from '@/lib/map/mustEatPeek';
import { normalizeName } from '@/lib/normalizeName';
import { detailPhotoSources } from '@/lib/map/spotPhoto';
import { prefetchRestaurantDetail, useCachedRestaurantDetail } from '@/lib/map/useRestaurantDetail';
import { rememberedSpotPhotoIndex, rememberSpotPhoto, spotGallery } from '@/lib/map/spotGallery';
import { haversineDistance, distanceLabel } from '@/lib/map/distance';
import { upcomingChange, useSpotStatus } from './useSpotStatus';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import { limitMapPhotos } from '@/lib/map/canWarmMap';
import { isPhoneViewport } from '@/lib/map/viewport';
import { useInkSafeLeading } from '@/lib/dom/inkSafeLeading';
import MapListEmpty, { type VisitAlternatives } from './MapListEmpty';
import SpotFacts from './SpotFacts';
import facts from './SpotFacts.module.css';
import { nameMeasure } from '@/lib/map/spotTypography';
import { listTip } from '@/lib/map/categoryTip';
import RestaurantHero, { PhotoNotice } from './RestaurantHero';
import { RestaurantBack } from './RestaurantPanel';
import hero from './RestaurantHero.module.css';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import { heartActionLabel } from '@/lib/map/heartLabel';
import { HeartIcon } from './icons';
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
  tip?: string;
  markCurrent?: boolean;
  plannedTime?: string;
  restaurant: MapRestaurant;
  peek: Peek;
  meters: number | null;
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
  function Item({ tip, markCurrent, plannedTime, restaurant, peek, meters, now, priority, fullPhotoLead }: ItemProps) {
    const { t, lang } = useTranslation();
    const loc = lang === 'de' ? 'de' : 'en';
    const status = useSpotStatus(restaurant, now);
    const current = status?.service ?? upcomingChange(status, loc) ?? status?.label.split(' · ')[0];
    const statusMain = plannedTime
      ? (loc === 'de' ? 'Geöffnet um ' : 'Open at ') + plannedTime.slice(11)
      : markCurrent && current ? (loc === 'de' ? 'Jetzt · ' : 'Now · ') + current : current;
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
    // Only the opening desktop panel needs a hint. Use the actual first
    // result so category, district and search links get the same treatment.
    if (typeof window === 'undefined' && priority && thumbnails[0]) {
      const { src, srcSet, sizes } = thumbnails[0];
      preload(src, {
        as: 'image',
        imageSrcSet: srcSet,
        imageSizes: sizes,
        media: '(min-width: 1024px)',
        fetchPriority: 'high',
      });
    }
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
        onPointerEnter={loadMapSheetDetail}
        onPointerDown={loadMapSheetDetail}
        onFocus={loadMapSheetDetail}
      >
        {/* Real <img> instead of a CSS background so the browser can natively
          lazy-load off-screen card photos (backgrounds always fetch eagerly). */}
        <div className={styles.rcardImg}>
          {!photos.length && <PhotoNotice />}
          {photos.length > 0 && (
            /* Der Streifen ist Schmuck: Fingerwischen blättert, alle Fotos
               stehen auch im Detail, das die Karte öffnet. Ohne `aria-hidden`
               wäre er ein Scroll-Bereich ohne Tastaturzugang. */
            <div ref={railRef} className={styles.rcardPhotos} aria-hidden="true" tabIndex={-1} {...handlers}>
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
          {meters != null && (
            <span className={`et-label et-label-paper ${styles.distance}`} data-spot-distance="">
              {distanceLabel(meters, loc)}
            </span>
          )}
        </div>

        <div className={styles.rcardBody}>
          <h2
            ref={nameRef}
            className={styles.rcardName}
            style={{ '--name-measure': nameMeasure(displayName) } as CSSProperties}
          >
            {displayName}
          </h2>
          <SpotFacts spot={restaurant} locale={loc} />
          {tip && <p className={styles.categoryTip} data-category-tip="">{tip}</p>}
        </div>

        {statusMain && (
          <span
            className={`et-label ${plannedTime || status?.isOpen ? 'et-label-open' : 'et-label-closed'} ${styles.openPill}`}
          >
            {statusMain}
          </span>
        )}

        {peek.kind !== 'none' && (
          <span className={styles.mustPeek}>
            <img
              src={mapCardThumbnail(peek.kind === 'open' ? peek.image : undefined)}
              alt={peek.kind === 'covered' ? t('mustEats.covered') : t('mustEats.revealed')}
              width="180" height="248" fetchPriority="low" decoding="async" draggable={false}
            />
          </span>
        )}
      </button>
    );
  },
  (prev, next) =>
    prev.restaurant === next.restaurant &&
    prev.tip === next.tip &&
    prev.now === next.now &&
    prev.markCurrent === next.markCurrent &&
    prev.plannedTime === next.plannedTime &&
    prev.meters === next.meters &&
    prev.priority === next.priority &&
    prev.fullPhotoLead === next.fullPhotoLead &&
    peekEqual(prev.peek, next.peek)
);

interface RestaurantListProps {
  category?: string;
  plannedTime?: string;
  restaurants: MapRestaurant[];
  userLocation: UserLocation | null;
  selectedId: string | null;
  onSelect: (r: MapRestaurant) => void;
  favoriteIds?: ReadonlySet<string>;
  onToggleFavorite?: (spot: MapRestaurant) => void;
  primaryMustEats: Map<string, MapMustEat>;
  searchCards?: MapMustEat[];
  unlockedIds: Set<string>;
  revealedMustEatIds: Set<string>;
  recovery?: FilterRecovery;
  alternatives?: SearchAlternatives<MapRestaurant>;
  areaMessage?: string;
  visit?: VisitAlternatives;
  onResetFilters?: () => void;
  onClearSearch?: () => void;
  /** Die laufende Suchanfrage. Nur fuer den Leerzustand: der nennt sie beim
   *  Namen, statt pauschal „nichts gefunden" zu sagen. */
  searchQuery?: string;
  /** In einer leeren Liste hilft ein Filter-Reset nur, wenn der Suchbegriff selbst Treffer hat. */
  hasQueryMatch?: boolean;
  /**
   * Obergrenze der gerenderten Zeilen. Der Stand liegt im Elternteil
   * (MapSectionBody), weil ein Sprung ins Detail diese Liste aushängt.
   */
  visibleRows: number;
  /** Die letzte gerenderte Zeile kommt in Sichtweite. */
  onNeedMoreRows: () => void;
}

export default function RestaurantList({
  category,
  plannedTime,
  restaurants,
  userLocation,
  selectedId,
  onSelect,
  favoriteIds,
  onToggleFavorite,
  primaryMustEats,
  searchCards,
  unlockedIds,
  revealedMustEatIds,
  recovery,
  alternatives,
  areaMessage,
  visit,
  onResetFilters,
  onClearSearch,
  searchQuery,
  hasQueryMatch,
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
  const rows = alternatives?.spots ?? restaurants.slice(0, budget);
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

  return (
    <>
      {!restaurants.length && <MapListEmpty
        areaMessage={areaMessage}
        visit={visit}
        heading={alternatives && alternativeLabel(alternatives.kind, lang === 'en' ? 'en' : 'de')}
        recovery={recovery}
        query={searchQuery}
        hasQueryMatch={hasQueryMatch}
        onResetFilters={onResetFilters}
        onClearSearch={onClearSearch}
      />}
      {rows.map((r, index) => (
        /* Keep the ranked slots in place when a first location fix replaces
           the editorial order. Photo state and heart always belong to the spot. */
        <form key={index} className={styles.rcardSlot} data-list-row={r._id} data-list-slug={r.slug} data-recommendation={alternatives?.kind} suppressHydrationWarning
          action={data => {
            if (data.has('heart')) onToggleFavorite?.(r);
            else onSelect(r);
          }}>
          <Item key={r._id}
            restaurant={r}
            tip={alternatives ? undefined : listTip(r, lang === 'en' ? 'en' : 'de', category, searchQuery)}
            meters={userLocation ? Math.round(haversineDistance(userLocation.lat, userLocation.lng, r.lat, r.lng)) : null}
            /* The first row peeks above the resting sheet edge. Its photo
               has real responsive sources in the opening HTML. */
            priority={index === 0}
            fullPhotoLead={fullPhotoLead}
            now={now}
            markCurrent={Boolean(alternatives && plannedTime)}
            plannedTime={alternatives ? undefined : plannedTime}
            // Beide Sets werden gebraucht: bei Anon-Nutzern enthält `unlockedIds` die
            // pre-revealed Must-Eat-IDs NICHT, daher prüft `resolvePeek` `revealedMustEatIds`
            // separat. Bei eingeloggten Nutzern ist `revealedMustEatIds` leer — harmloser No-op.
            peek={resolvePeek(primaryMustEats.get(r._id), unlockedIds, revealedMustEatIds)}
          />
          {onToggleFavorite && (
            <button key={r._id + '-heart'} type="submit" name="heart" value="1" className={styles.listHeart} data-list-heart=""
              aria-label={`${heartActionLabel(!!favoriteIds?.has(r._id), lang)} · ${r.name}`}
              aria-pressed={!!favoriteIds?.has(r._id)}>
              <HeartIcon outlined filled={!!favoriteIds?.has(r._id)} />
            </button>
          )}
        </form>
      ))}
      {searchCards && restaurants.length > 0 && <template data-opening-templates="">
        {typeof window === 'undefined' && <>
          <RestaurantBack label={detailCloseLabel('list', lang)} />
          <RestaurantHero restaurant={restaurants[0]} locale={lang} />
          <MapListEmpty query="__query__" onClearSearch={onClearSearch} />
          <MapListEmpty query="__query__" hasQueryMatch onResetFilters={onResetFilters} />
          <MapListEmpty onResetFilters={onResetFilters} />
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
                categoryTips: restaurants.map(r => r.categoryTips),
                photo: restaurants.map(r => r.photo),
                priceRange: restaurants.map(r => r.priceRange),
                peek: restaurants.map(r => resolvePeek(primaryMustEats.get(r._id), unlockedIds, revealedMustEatIds)),
              },
              dishes: searchCards.filter(c => c.dish).map(c => ({ restaurant: { _id: c.restaurant._id }, dish: c.dish })),
              style: {
                openPill: styles.openPill, open: t('map.open'), closed: t('map.closed'),
                preview: hero.rdHeroPreview, photoNotice: hero.photoNotice, photosSoon: t('map.photosSoon'),
                slot: styles.rcardSlot, card: styles.rcard, image: styles.rcardImg, photos: styles.rcardPhotos,
                photo: styles.rcardPhoto, body: styles.rcardBody, name: styles.rcardName, meta: facts.facts,
                categoryTip: styles.categoryTip, peek: styles.mustPeek, covered: t('mustEats.covered'), revealed: t('mustEats.revealed'),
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

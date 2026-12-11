'use client';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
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
import { LIST_PHOTO_SIZES, spotPhotoSrcSet } from '@/lib/map/spotPhoto';
import { prefetchRestaurantDetail, useCachedRestaurantDetail } from '@/lib/map/useRestaurantDetail';
import { rememberedSpotPhotoIndex, rememberSpotPhoto, spotGallery } from '@/lib/map/spotGallery';
import { DAY_LABELS } from '@/lib/map/openingHours';
import { isPhoneViewport } from '@/lib/map/viewport';
import { useInkSafeLeading } from '@/lib/dom/inkSafeLeading';
import MapListEmpty from './MapListEmpty';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import { usePhotoRail } from './usePhotoRail';
import styles from './RestaurantList.module.css';

// A stationary phone only needs the first few photos. Once the list moves,
// a quick flick can outrun the CDN, so keep four screens ready ahead.
const PHONE_START_LEAD_PX = 900;
const PHOTO_LEAD_PX = 3200;
// Native lazy-loading still fetches several phone screens ahead. Desktop's
// visible rows get their real source in the server HTML; smaller screens start with
// the first three photos, then the observer supplies the rest.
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
  initialPhoto: boolean;
  fullPhotoLead: boolean;
  onClick: (r: MapRestaurant) => void;
}

// `resolvePeek` returns a fresh object per render, so the memo comparison
// checks it by value — everything else is identity-stable from the parent.
function peekEqual(a: Peek, b: Peek): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind !== 'open' || b.kind !== 'open' || a.image === b.image;
}

const Item = memo(
  function Item({ restaurant, peek, now, priority, initialPhoto, fullPhotoLead, onClick }: ItemProps) {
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
      now && restaurant.openingHours
        ? getOpenStatus(restaurant.openingHours, now, statusLabels)
        : null;

    const district = restaurant.bezirk?.name ?? restaurant.district ?? null;

    // The cuisine, as on the detail sheet — the categories are what the filter
    // above the list already says.
    const cuisine = restaurant.cuisineType ? localizedCuisine(restaurant.cuisineType, loc) : null;
    const [statusMain] = status?.label ? status.label.split(' · ') : [];
    const displayName = normalizeName(restaurant.name);
    const nameRef = useRef<HTMLHeadingElement>(null);
    useInkSafeLeading(nameRef, displayName);

    // Warm the on-demand detail fields once a card scrolls near the viewport —
    // by the time the user taps it, the story text is already cached and the
    // detail opens complete (no skeleton).
    const cardRef = useRef<HTMLDivElement>(null);
    /* Preload photos ahead of the viewport.
       The first three rows have real sources in the server HTML. Other rows start
       with desktop-only sources, keeping offscreen sheet photos out of the
       initial download. On phones, distant rows release their decoded photos
       to bound memory; their fixed aspect ratio preserves the list layout.
       Desktop keeps loaded photos because its panel clips the observer.
       `null` preserves the responsive server markup until observation starts. */
    const [photoNear, setPhotoNear] = useState<boolean | null>(priority ? true : null);
    useEffect(() => {
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') return;
      const lead = !fullPhotoLead && isPhoneViewport() ? PHONE_START_LEAD_PX : PHOTO_LEAD_PX;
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
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            prefetchRestaurantDetail(restaurant.slug);
            setDetailNear(true);
            io.disconnect();
          }
        },
        { rootMargin: '300px 0px' }
      );
      io.observe(el);
      return () => io.disconnect();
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
    const { railRef, page, handlers } = usePhotoRail(photos.length, {
      touchDrag: true,
      // Zurück aus dem Detail steht die Karte auf dem Foto, das dort zuletzt
      // zu sehen war — und das Detail öffnet auf dem aus der Liste.
      startPage: rememberedSpotPhotoIndex(restaurant.slug, photos),
      onPage: (next) => rememberSpotPhoto(restaurant.slug, photos[next]),
    });

    return (
      /* Ein div mit Knopf-Rolle statt <button>: im Knopf liegt der
         Foto-Streifen, und ein Scroll-Bereich gehört nicht in einen <button>.
         Enter und Leertaste ersetzen, was der Knopf von selbst konnte. */
      <div
        ref={cardRef}
        role="button"
        tabIndex={0}
        className={styles.rcard}
        onPointerEnter={loadMapSheetDetail}
        onPointerDown={loadMapSheetDetail}
        onFocus={loadMapSheetDetail}
        onClick={() => onClick(restaurant)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          onClick(restaurant);
        }}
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
                      {photoNear === null && !initialPhoto && (
                        <source
                          media="(min-width: 1024px)"
                          srcSet={spotPhotoSrcSet(img.full)}
                          sizes="400px"
                        />
                      )}
                      <img
                        src={photoNear === null && !initialPhoto ? EMPTY_PHOTO : sanityImageLoader({ src: img.full, width: 600 })}
                        /* Dieselben Stufen wie die Fotos im Restaurant-Detail
                         (lib/map/spotPhoto.ts) — so kommt dort das erste Foto aus
                         dem Cache. */
                        srcSet={photoNear === null && !initialPhoto ? undefined : spotPhotoSrcSet(img.full)}
                        sizes={LIST_PHOTO_SIZES}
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
                        fetchPriority={priority && index === 0 ? 'high' : undefined}
                        decoding={priority && index === 0 ? 'sync' : 'async'}
                        draggable={false}
                      />
                    </picture>
                  )}
                  {!initialPhoto && (
                    <noscript>
                      <img
                        src={sanityImageLoader({ src: img.full, width: 600 })}
                        srcSet={spotPhotoSrcSet(img.full)}
                        sizes={LIST_PHOTO_SIZES}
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

        {/* Geöffnet: ein Streifen schwarzes Band wie ein gesetzter Filter;
            geschlossen: Rot. Getragen vom Wort und von Hell gegen Dunkel,
            nicht von Grün gegen Rot. */}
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
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          </span>
        )}

        <div className={styles.rcardBody}>
          <h2 ref={nameRef} className={styles.rcardName}>
            <span className="et-label-title et-label-tape">{displayName}</span>
          </h2>
          {(district || cuisine) && (
            <p className={styles.rcardMeta}>
              <span className="et-label et-label-paper et-label-tape">
                {[district, cuisine].filter(Boolean).join(' · ')}
              </span>
            </p>
          )}
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.restaurant === next.restaurant &&
    prev.now === next.now &&
    prev.priority === next.priority &&
    prev.initialPhoto === next.initialPhoto &&
    prev.fullPhotoLead === next.fullPhotoLead &&
    prev.onClick === next.onClick &&
    peekEqual(prev.peek, next.peek)
);

interface RestaurantListProps {
  restaurants: MapRestaurant[];
  userLocation: UserLocation | null;
  selectedId: string | null;
  onSelect: (r: MapRestaurant) => void;
  primaryMustEats: Map<string, MapMustEat>;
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
  unlockedIds,
  revealedMustEatIds,
  onResetFilters,
  onClearSearch,
  searchQuery,
  filtersActive,
  visibleRows,
  onNeedMoreRows,
}: RestaurantListProps) {
  const [fullPhotoLead, setFullPhotoLead] = useState(selectedId !== null);
  useEffect(() => {
    if (fullPhotoLead || !isPhoneViewport()) return;
    const expand = () => setFullPhotoLead(true);
    window.addEventListener('scroll', expand, { once: true, passive: true });
    return () => window.removeEventListener('scroll', expand);
  }, [fullPhotoLead]);

  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const refresh = () => setNow(new Date());
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(timer);
  }, []);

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
      /* Vorlauf, damit die nächsten Karten stehen, bevor die letzte sichtbare
         Zeile den unteren Rand erreicht — sonst sieht man das Nachladen. Der
         volle Vorlauf hält auch bei einem schnellen Wisch genug Zeilen bereit. */
      { rootMargin: `${PHOTO_LEAD_PX}px 0px` }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [onNeedMoreRows, hasMoreRows, budget]);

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
        <div key={r._id} className={styles.rcardSlot} data-list-row={r._id}>
          <Item
            restaurant={r}
            /* The first row peeks above the fold at the sheet's resting stop,
               so it is the map page's LCP candidate and must not be lazy. */
            priority={index === 0}
            initialPhoto={index < 3}
            fullPhotoLead={fullPhotoLead}
            now={now}
            // Beide Sets werden gebraucht: bei Anon-Nutzern enthält `unlockedIds` die
            // pre-revealed Must-Eat-IDs NICHT, daher prüft `resolvePeek` `revealedMustEatIds`
            // separat. Bei eingeloggten Nutzern ist `revealedMustEatIds` leer — harmloser No-op.
            peek={resolvePeek(primaryMustEats.get(r._id), unlockedIds, revealedMustEatIds)}
            onClick={onSelect}
          />
        </div>
      ))}
      {/* Messpunkt, keine Zeile: kommt er in Sichtweite, rendert die Liste die
          nächsten Karten. */}
      {hasMoreRows && <div ref={sentinelRef} className={styles.moreSentinel} aria-hidden="true" />}
    </>
  );
}

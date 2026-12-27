'use client';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { preload } from 'react-dom';
import { useRestaurantDetail, type RestaurantGalleryImage } from '@/lib/map/useRestaurantDetail';
import type { MapRestaurant, MapMustEat } from '@/lib/types';
import {
  formatWalkingTime,
  haversineDistance,
  type UserLocation,
  showsPackPromos,
  type UserTier,
} from '@/lib/map';
import { useTranslation } from '@/lib/i18n';
import { pickLocale } from '@/lib/i18n/pickLocale';
import { useLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import styles from './RestaurantDetail.module.css';
import type { DetailOrigin } from '@/lib/map/phoneSheetSnaps';
import { HeartIcon, BackIcon } from './icons';
import { pendingStreetLayer } from './loadStreetLayer';
import { useHeartCount } from '@/lib/map/useHeartCount';
import { heartCountShort } from '@/lib/map/heartLabel';
import {
  addressLines,
  classifyWebsite,
} from './restaurantDetail.helpers';
import { normalizeName } from '@/lib/normalizeName';
import { useLoginModal } from '@/lib/auth';
import ShareButton from '../ShareButton';
import heroStyles from './RestaurantHero.module.css';
import RestaurantHero from './RestaurantHero';
import RestaurantGallery from './RestaurantGallery';
import { spotGallery } from '@/lib/map/spotGallery';
import RestaurantDetailArticles from './RestaurantDetailArticles';
import PackPoster from '../PackPoster';
import { trackEvent } from '@/lib/analytics';
import VisitHours from '../VisitHours';
import { mustEatCardSrc, mustEatDetailSrc } from '@/lib/must-eat/cardImage';
import { UNLOCK_RADIUS_METERS } from './useMustEatDetailState';

function MustEatMiniCard({
  mustEat,
  unlocked,
  inReach,
  onClick,
}: {
  mustEat: MapMustEat;
  unlocked: boolean;
  /** Innerhalb des Aufdeck-Radius. Eine verdeckte Karte zittert dann schon
   *  hier, wie im Must-Eat-Detail — wer im Lokal steht, sieht, dass es etwas
   *  aufzudecken gibt, bevor er die Karte antippt (Betreiber, 24.09.2026). */
  inReach: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const dish = mustEat.dish ?? 'Must Eat';
  const ready = !unlocked && inReach;
  function prepareDetail() {
    void import('./MustEatDetail').catch(() => {});
    if (unlocked && mustEat.image) {
      preload(mustEatDetailSrc(mustEat.image), { as: 'image' });
    }
  }

  return (
    <li>
      <button
        type="button"
        className={`${styles.medish}${ready ? ` ${styles.medishReady}` : ''}`}
        onPointerEnter={prepareDetail}
        onPointerDown={prepareDetail}
        onFocus={prepareDetail}
        onClick={onClick}
        aria-label={unlocked ? dish : ready ? t('map.revealHere') : t('map.hiddenMustEatAria')}
        data-reveal-ready={ready ? '' : undefined}
      >
        <div className={styles.medishPh}>
          <img
            src={unlocked && mustEat.image ? mustEatCardSrc(mustEat.image, 360) : '/pics/card-back-360.webp?v=20261104'}
            alt={unlocked ? dish : ''}
            width="360"
            height="495"
          />
        </div>
      </button>
    </li>
  );
}

interface RestaurantDetailProps {
  restaurant: MapRestaurant;
  mustEats: MapMustEat[];
  unlockedIds: Set<string>;
  revealedMustEatIds: Set<string>;
  userLocation: UserLocation | null;
  uid: string | null;
  userTier: UserTier;
  onClose: () => void;
  /** Where the X lands: the list row the spot was opened from, or the map
   *  the marker was tapped on. Only the accessible name changes. */
  closeTarget?: DetailOrigin;
  onMustEatClick: (m: MapMustEat) => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}

export default function RestaurantDetail({
  restaurant,
  mustEats,
  unlockedIds,
  revealedMustEatIds,
  userLocation,
  uid,
  userTier,
  onClose,
  closeTarget = 'list',
  onMustEatClick,
  isFavorite,
  onToggleFavorite,
}: RestaurantDetailProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { open: openLoginModal } = useLoginModal();
  const { count: heartCount } = useHeartCount(restaurant._id, pendingStreetLayer);

  const heartCountText = heartCountShort(heartCount, locale);
  const heartAction = isFavorite
    ? (locale === 'en' ? 'Remove heart' : 'Herz entfernen')
    : (locale === 'en' ? 'Heart this spot' : 'Spot herzen');
  const heartUnit = locale === 'en'
    ? (heartCount === 1 ? 'heart' : 'hearts')
    : (heartCount === 1 ? 'Herz' : 'Herzen');

  // The map list payload carries hero/list fields only; editorial and contact
  // fields load on demand when the sheet opens and merge over the list object,
  // cached per slug. `r` is the merged view used for rendering.
  const { detail, loading: detailLoading, retry } = useRestaurantDetail(restaurant.slug);
  const r = useMemo(
    () => (detail ? { ...restaurant, ...detail } : restaurant),
    [restaurant, detail]
  );

  /* Ein anderer Spot beginnt oben. Das Detail bleibt beim Wechsel gemountet
     (Pager, Pin-Klick auf der Karte, Suche) und damit auch sein Scroller — auf
     Desktop stand der neue Spot sonst dort, wo man im alten hingescrollt hatte
     (Nutzer, 28.09.2026). Hier statt in jedem Aufrufer, damit kein Weg in ein
     anderes Detail es vergisst. Vor dem Paint, sonst blitzt die alte Position. */
  const scrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [restaurant._id]);

  /* Das Foto scrollt mit seinen Knöpfen weg. Sobald der Pfeil darin verdeckt
     ist (am Telefon unter Kartenstreifen und Griff), übernimmt die feste
     Leiste Zurück, Name und Herz, wie bei Airbnb. */
  const backRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [barShown, setBarShown] = useState(false);
  useEffect(() => {
    const back = backRef.current;
    const bar = barRef.current;
    if (!back || !bar || typeof IntersectionObserver === 'undefined') return;
    let observer: IntersectionObserver | undefined;
    const observe = () => {
      observer?.disconnect();
      setBarShown(false);
      const top = parseFloat(getComputedStyle(bar).top);
      const line = Number.isFinite(top) ? Math.max(0, Math.round(top)) : 0;
      observer = new IntersectionObserver(
        ([entry]) => setBarShown(entry.intersectionRatio < 1 && entry.boundingClientRect.top < line),
        { rootMargin: `-${line}px 0px 0px 0px`, threshold: [0, 1] }
      );
      observer.observe(back);
    };
    observe();
    window.addEventListener('resize', observe);
    return () => {
      window.removeEventListener('resize', observe);
      observer?.disconnect();
      setBarShown(false);
    };
  }, [restaurant._id]);

  const displayName = normalizeName(r.name);
  const galleryImages = useMemo<RestaurantGalleryImage[]>(() => {
    if (!detail) return [];
    return spotGallery(
      r.photo
        ? {
            _key: `${r._id}-hero`,
            thumb: restaurant.photo ?? r.photo,
            full: r.photo,
            alt: displayName,
            credit: r.photoCredit,
            creditUrl: r.photoCreditUrl,
          }
        : null,
      detail.gallery
    );
  }, [detail, displayName, r._id, r.photo, r.photoCredit, r.photoCreditUrl, restaurant.photo]);

  const meters = userLocation
    ? haversineDistance(userLocation.lat, userLocation.lng, r.lat, r.lng)
    : null;
  const walkingTime = meters !== null ? formatWalkingTime(meters) : null;

  const loc = locale === 'en' ? 'en' : 'de';

  const websiteInfo = classifyWebsite(r.website);
  const igHandle = r.instagramHandle || (websiteInfo?.kind === 'instagram' ? websiteInfo.handle : null);
  const igUrl = r.instagramHandle
    ? `https://instagram.com/${r.instagramHandle}`
    : websiteInfo?.kind === 'instagram' ? websiteInfo.url : null;

  // One Maps button. A name+address Google search always resolves, unlike a
  // possibly stale curated mapsUrl.
  const mapsHref = r.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name}, ${r.address}`)}`
    : (r.mapsUrl ?? null);

  const addressParts = addressLines(r.address);

  // Editorial prose is DE-base with an optional EN override, same convention as
  // the public /restaurant/[slug] page (pickLocale).
  const storyText =
    pickLocale(r.description, r.descriptionEn, loc) ??
    pickLocale(r.shortDescription, r.shortDescriptionEn, loc) ??
    '';
  const tipText = pickLocale(r.tip, r.tipEn, loc);
  const hasStory = !!storyText;
  const hasTipp = !!tipText;

  let reservationProvider: string | null = null;
  if (r.reservationUrl) {
    try {
      const host = new URL(r.reservationUrl).hostname.toLowerCase();
      if (host.includes('opentable')) reservationProvider = 'OpenTable';
      else if (host.includes('resy.com')) reservationProvider = 'Resy';
      else if (host.includes('thefork')) reservationProvider = 'TheFork';
      else if (host.includes('quandoo')) reservationProvider = 'Quandoo';
      else if (host.includes('bookatable')) reservationProvider = 'Bookatable';
      else if (host.includes('resmio')) reservationProvider = 'Resmio';
      else if (host.includes('sevenrooms')) reservationProvider = 'SevenRooms';
    } catch {}
  }

  const isCardOpen = (m: MapMustEat) => unlockedIds.has(m._id) || revealedMustEatIds.has(m._id);
  const cards = mustEats.slice(0, 4);
  // Im Fächer soll die erste sichtbare Vorderseite frei liegen.
  const front = cards.findIndex(isCardOpen);
  if (cards.length >= 3 && front >= 0 && !isCardOpen(cards[1])) {
    const [card] = cards.splice(front, 1);
    cards.splice(1, 0, card);
  }

  const showBooster = showsPackPromos(userTier);
  const isAnon = !uid;
  const boosterHref = locale === routing.defaultLocale ? '/packs' : `/${locale}/packs`;
  const openStarterLogin = () => {
    trackEvent('login_start', { method: 'starter_pack_banner' });
    openLoginModal();
  };

  return (
    <div className={styles.detail} data-detail-root="restaurant" role="dialog" aria-label={r.name}>
      <div ref={scrollRef} className={styles.scroll} data-detail-scroll>
        {/* Sie doppelt die Knöpfe im Foto und bleibt deshalb aus Vorlesern und
            Tab-Folge heraus. */}
        <div
          ref={barRef}
          className={styles.rdBar}
          data-shown={barShown ? '' : undefined}
          aria-hidden="true"
        >
          <div className={styles.rdBarInner}>
            <button type="button" tabIndex={-1} className={styles.rdBarBtn} onClick={onClose}>
              <BackIcon />
            </button>
            <span className={styles.rdBarName}>{displayName}</span>
            {onToggleFavorite && (
              <button
                type="button"
                tabIndex={-1}
                className={styles.rdBarBtn}
                aria-pressed={!!isFavorite}
                onClick={onToggleFavorite}
              >
                <HeartIcon filled={!!isFavorite} />
              </button>
            )}
          </div>
        </div>
        <div className={styles.paper}>
          <RestaurantHero
            restaurant={r}
            locale={locale}
            closeTarget={closeTarget}
            onClose={onClose}
            backRef={backRef}
            cards={cards.length > 0 && (
              <section className={styles.rdMustSection} aria-label={t('map.mustEatsExplainer')}>
                <ol className={styles.rdMustGrid}>
                  {cards.map((m) => (
                    <MustEatMiniCard
                      key={m._id}
                      mustEat={m}
                      unlocked={isCardOpen(m)}
                      inReach={meters !== null && meters <= UNLOCK_RADIUS_METERS}
                      onClick={() => onMustEatClick(m)}
                    />
                  ))}
                </ol>
                <h3 className={styles.rdMustTitle}>
                  <em className="et-label-must-eat">{cards.length === 1 ? 'Must Eat.' : 'Must Eats.'}</em>
                </h3>
              </section>
            )}
            previewPhoto={!detail ? restaurant.photo : null}
            gallery={galleryImages.length > 0 && <RestaurantGallery key={r._id} images={galleryImages} restaurantName={displayName} slug={r.slug} />}>
            {/* Free heart icon and public count; tapping toggles the favorite. */}
            {onToggleFavorite && (
              <button
                type="button"
                className={heroStyles.rdHeartToggle}
                aria-label={heartCountText ? `${heartAction} · ${heartCountText} ${heartUnit}` : heartAction}
                aria-pressed={!!isFavorite}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite();
                }}
              >
                <HeartIcon filled={!!isFavorite} />
                {heartCountText && <span>{heartCountText}</span>}
              </button>
            )}
          </RestaurantHero>
          <div className={styles.visit}>
            {addressParts.length > 0 && (
              <div>
                <a
                  className={styles.rdAddress}
                  aria-label={`${t('map.address')}: ${addressParts.join(', ')}`}
                  href={mapsHref ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('restaurant_maps_clicked', {
                    restaurant_id: r._id,
                    restaurant_slug: r.slug,
                  })}
                >
                  {addressParts.join(', ')}
                </a>
                {walkingTime && (
                  <p className={styles.rdVMeta}>
                    {walkingTime} {t('map.walkMinutes')}
                  </p>
                )}
              </div>
            )}
            <VisitHours key={r._id} calendar={r} locale={loc} />
            <div className={styles.rdActs}>
              {r.reservationUrl && (
                <a
                  className={`et-btn et-btn-sm et-btn-restaurant ${styles.rdActBtn}`}
                  href={r.reservationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackEvent('restaurant_reservation_clicked', {
                      restaurant_id: r._id,
                      restaurant_slug: r.slug,
                      provider: reservationProvider ?? 'other',
                    })
                  }
                >
                  {t('map.reserve')}
                </a>
              )}
              {mapsHref && (
                <a
                  className={`et-btn et-btn-sm et-btn-restaurant ${styles.rdActBtn}`}
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackEvent('restaurant_maps_clicked', {
                      restaurant_id: r._id,
                      restaurant_slug: r.slug,
                    })
                  }
                >
                  {t('map.maps')}
                </a>
              )}
              {r.menuUrl && (
                <a
                  className={`et-btn et-btn-sm et-btn-restaurant ${styles.rdActBtn}`}
                  href={r.menuUrl}
                  target="_blank"
                  rel="noopener nofollow noreferrer"
                  onClick={() =>
                    trackEvent('restaurant_menu_clicked', {
                      restaurant_id: r._id,
                      restaurant_slug: r.slug,
                    })
                  }
                >
                  {locale === 'en' ? 'Menu' : 'Speisekarte'}
                </a>
              )}
            </div>
            <div className={styles.rdMore}>
              {r.phone && (
                <a className={`et-btn et-btn-sm et-btn-text ${styles.rdActBtn}`} href={`tel:${r.phone.replace(/\s+/g, '')}`}>
                  {locale === 'en' ? 'Call' : 'Anrufen'}
                </a>
              )}
              {websiteInfo?.kind === 'web' && (
                <a
                  className={`et-btn et-btn-sm et-btn-text ${styles.rdActBtn}`}
                  href={websiteInfo.url}
                  target="_blank"
                  rel="noopener nofollow noreferrer"
                >
                  Website
                </a>
              )}
              {igUrl && (
                <a
                  className={`et-btn et-btn-sm et-btn-text ${styles.rdActBtn}`}
                  href={igUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={igHandle ? `@${igHandle}` : undefined}
                >
                  Instagram
                </a>
              )}
              <ShareButton
                title={r.name}
                slug={r.slug}
                contentType="restaurant"
                className={`et-btn et-btn-sm et-btn-text ${styles.rdActBtn}`}
                label={t('map.share')}
                copiedLabel={locale === 'en' ? 'Copied' : 'Kopiert'}
              />
            </div>
          </div>
        </div>
        {!detail && !detailLoading && <div className={styles.rdRetry}>
          <p role="status">{locale === 'en' ? 'Additional spot details are unavailable.' : 'Weitere Spotdetails sind gerade nicht verfügbar.'}</p>
          <button type="button" className="et-btn et-btn-sm" onClick={retry}>
            {locale === 'en' ? 'Retry spot details' : 'Spotdetails erneut laden'}
          </button>
        </div>}

        {/* BODY — Fließtext wie auf der Spot-Seite. Solange das Detail noch
            lädt, halten Platzhalterzeilen den Raum, damit nichts springt. */}
        {hasStory ? (
          <div className={styles.rdBody}>
            {storyText.split('\n\n').map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        ) : detailLoading ? (
          <div className={`${styles.rdBody} ${styles.rdBodySkel}`} aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        ) : null}

        {/* INSIDER-TIPP — kleiner Zwischentitel über grossem Zitat, wie auf
            der Spot-Seite; kein Kasten. */}
        {hasTipp && (
          <section className={styles.rdTipp}>
            <h3 className={`et-label ${styles.rdSecH}`}>{t('map.insiderTip')}</h3>
            <p className={styles.rdTippText}>„{tipText}“</p>
          </section>
        )}

        <RestaurantDetailArticles articles={detail?.articles ?? []} locale={loc} />

        {/* PACK PROMO — anon + starter only, qualitative (no counts/prices). */}
        {showBooster && (
          <PackPoster
            compactArtwork
            offer={isAnon ? 'starter' : 'booster'}
            headline={isAnon ? t('map.starterPromoTitle') : t('map.boosterTitle')}
            body={isAnon ? t('map.starterPromoBody') : t('map.boosterDesc')}
            actions={
              isAnon ? (
                <button type="button" className="et-btn et-btn-lg" onClick={openStarterLogin}>
                  {t('map.starterCta')}
                </button>
              ) : (
                <a href={boosterHref} className="et-btn et-btn-lg">
                  {t('map.boosterCta')}
                </a>
              )
            }
          />
        )}
      </div>
    </div>
  );
}

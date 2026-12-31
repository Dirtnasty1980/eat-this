'use client';
import RelatedSpots, { type RelatedNavigation } from './RelatedSpots';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { preload } from 'react-dom';
import { useRestaurantDetail, type RestaurantGalleryImage } from '@/lib/map/useRestaurantDetail';
import { distanceLabel } from '@/lib/map/distance';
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
import { VisitIcon } from './icons';
import {
  addressLines,
  classifyWebsite,
} from './restaurantDetail.helpers';
import RouteChooser from './RouteChooser';
import { normalizeName } from '@/lib/normalizeName';
import { useLoginModal } from '@/lib/auth';
import ShareButton from '../ShareButton';
import RestaurantHero from './RestaurantHero';
import MapStory from './MapStory';
import RestaurantGallery from './RestaurantGallery';
import { spotGallery } from '@/lib/map/spotGallery';
import RestaurantDetailArticles from './RestaurantDetailArticles';
import PackPoster from '../PackPoster';
import { trackEvent } from '@/lib/analytics';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import { useSpotStatus } from './useSpotStatus';
import { dateKey, visitWindow } from '@/lib/map/openingHours';
import { visitDayLabel, visitTime } from '@/lib/map/visitTime';
import VisitHours from '../VisitHours';
import { mapCardThumbnail } from '@/lib/map/mustEatPeek';
import { mustEatDetailSrc } from '@/lib/must-eat/cardImage';
import { UNLOCK_RADIUS_METERS } from './useMustEatDetailState';

// Erst im sichtbaren Bereich starten. Eine Karte gibt den Hinweis nach
// ihrem letzten Ausschlag an die nächste verdeckte Karte weiter.
function hintWhenVisible(grid: HTMLOListElement, inReach: boolean) {
  if (typeof IntersectionObserver === 'undefined') return;
  const cards = grid.querySelectorAll<HTMLButtonElement>('[data-covered]');
  if (!cards.length) return;
  let index = 0;
  function advance(event: AnimationEvent) {
    if (event.target !== cards[index]?.querySelector('img')) return;
    if (inReach && cards.length === 1) return;
    delete cards[index].dataset.cardHint;
    index = inReach ? (index + 1) % cards.length : index + 1;
    if (cards[index]) cards[index].dataset.cardHint = '';
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio < 0.75) return;
    observer.disconnect();
    cards[0].dataset.cardHint = '';
  }, { threshold: 0.75 });
  const event = inReach ? 'animationiteration' : 'animationend';
  grid.addEventListener(event, advance);
  observer.observe(grid);
  return () => {
    observer.disconnect();
    grid.removeEventListener(event, advance);
    if (cards[index]) delete cards[index].dataset.cardHint;
  };
}

function MustEatMiniCard({
  mustEat,
  number,
  unlocked,
  inReach,
  onClick,
}: {
  mustEat: MapMustEat;
  number?: number;
  unlocked: boolean;
  /** Im Aufdeck-Radius wiederholen die verdeckten Karten den Hinweis. */
  inReach: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const dish = mustEat.dish ?? 'Must Eat';
  const ready = !unlocked && inReach;
  const action = t('map.revealMustEat');
  const label = unlocked ? dish : ready ? `${action} · ${t('map.revealHere')}` : action;
  function prepareDetail() {
    void import('./MustEatDetail').catch(() => {});
    if (unlocked && mustEat.image) {
      preload(mustEatDetailSrc(mustEat.image), { as: 'image' });
    }
  }

  return (
    <li>
      <button
        data-covered={unlocked ? undefined : ''}
        type="button"
        className={styles.medish}
        onPointerEnter={prepareDetail}
        onPointerDown={prepareDetail}
        onFocus={prepareDetail}
        onClick={onClick}
        aria-label={number ? `Must Eat ${number} · ${label}` : label}
        data-reveal-ready={ready ? '' : undefined}
      >
        <img src={mapCardThumbnail(unlocked ? mustEat.image : undefined)}
          alt="" width="180" height="248" draggable={false} />
      </button>
    </li>
  );
}

interface RestaurantDetailProps {
  initialBerlinTime?: Date;
  plannedTime?: string;
  related: RelatedNavigation;
  restaurant: MapRestaurant;
  mustEats: MapMustEat[];
  unlockedIds: Set<string>;
  revealedMustEatIds: Set<string>;
  userLocation: UserLocation | null;
  uid: string | null;
  userTier: UserTier;
  onMustEatClick: (m: MapMustEat) => void;
}

export default function RestaurantDetail({
  initialBerlinTime,
  plannedTime,
  related,
  restaurant,
  mustEats,
  unlockedIds,
  revealedMustEatIds,
  userLocation,
  uid,
  userTier,
  onMustEatClick,
}: RestaurantDetailProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { open: openLoginModal } = useLoginModal();
  // The map list payload carries hero/list fields only; editorial and contact
  // fields load on demand when the sheet opens and merge over the list object,
  // cached per slug. `r` is the merged view used for rendering.
  const { detail, loading: detailLoading, retry } = useRestaurantDetail(restaurant.slug);
  const r = useMemo(
    () => (detail ? { ...restaurant, ...detail } : restaurant),
    [restaurant, detail]
  );

  const now = useBerlinMinute();
  const callLabel = locale === 'en' ? 'Call' : 'Anrufen';
  // Render the status with the initial map clock until the live minute takes over.
  const clock = now ?? initialBerlinTime ?? null;
  const status = useSpotStatus(r, clock);
  const at = plannedTime && clock ? visitTime(plannedTime, clock) : null;
  const hours = at && visitWindow(r, at);

  /* Ein anderer Spot beginnt oben. Das Detail bleibt beim Wechsel gemountet
     (Pager, Pin-Klick auf der Karte, Suche) und damit auch sein Scroller — auf
     Desktop stand der neue Spot sonst dort, wo man im alten hingescrollt hatte
     (Nutzer, 28.09.2026). Hier statt in jedem Aufrufer, damit kein Weg in ein
     anderes Detail es vergisst. Vor dem Paint, sonst blitzt die alte Position. */
  const scrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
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
  const loc = locale === 'en' ? 'en' : 'de';
  const walkingTime = meters !== null ? formatWalkingTime(meters, loc) : null;

  const websiteInfo = classifyWebsite(r.website);
  const igHandle = r.instagramHandle || (websiteInfo?.kind === 'instagram' ? websiteInfo.handle : null);
  const igUrl = r.instagramHandle
    ? `https://instagram.com/${r.instagramHandle}`
    : websiteInfo?.kind === 'instagram' ? websiteInfo.url : null;

  const mapsHref = r.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name}, ${r.address}`)}`
    : undefined;
  const trackMaps = () => trackEvent('restaurant_maps_clicked', {
    restaurant_id: r._id,
    restaurant_slug: r.slug,
  });

  const addressParts = addressLines(r.address);

  const tipText = pickLocale(r.tip, r.tipEn, loc);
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
  const gridRef = useRef<HTMLOListElement>(null);
  const inReach = meters !== null && meters <= UNLOCK_RADIUS_METERS;
  const coveredIds = mustEats.filter(m => !isCardOpen(m)).map(m => m._id).join(',');
  useEffect(() => {
    if (gridRef.current && coveredIds) return hintWhenVisible(gridRef.current, inReach);
  }, [coveredIds, inReach]);

  const showBooster = showsPackPromos(userTier);
  const isAnon = !uid;
  const boosterHref = locale === routing.defaultLocale ? '/packs' : `/${locale}/packs`;
  const openStarterLogin = () => {
    trackEvent('login_start', { method: 'starter_pack_banner' });
    openLoginModal();
  };

  return (
    <div className={styles.detail} data-detail-root="restaurant">
      <div ref={scrollRef} className={styles.scroll} data-detail-scroll>
        <div className={styles.paper}>
          <RestaurantHero
            restaurant={r}
            status={status}
            locale={locale}
            pendingGallery={detailLoading && restaurant.hasGallery}
            previewPhoto={!detail ? restaurant.photo : null}
            gallery={galleryImages.length > 0 && <RestaurantGallery key={r._id} images={galleryImages} restaurantName={displayName} slug={r.slug} />}
          />
          <div className={styles.visit}>
            <div
              className={styles.arrival}
              data-beside={(mustEats.length > 0 && mustEats.length <= 3 && addressParts.length > 0) || undefined}
            >
              {mustEats.length > 0 && (
                <section className={styles.rdMustSection} data-spot-cards="" aria-label={t('map.mustEatsExplainer')}>
                  <ol ref={gridRef} className={styles.rdMustGrid}>
                    {mustEats.map((m, i) => (
                      <MustEatMiniCard
                        key={m._id}
                        mustEat={m}
                        number={mustEats.length > 1 ? i + 1 : undefined}
                        unlocked={isCardOpen(m)}
                        inReach={inReach}
                        onClick={() => onMustEatClick(m)}
                      />
                    ))}
                  </ol>
                </section>
              )}
              <div className={styles.locationRow}>
                <div>
                  {addressParts.length > 0 && (
                    <a
                      className={styles.rdAddress}
                      aria-label={`${t('map.address')}: ${addressParts.join(' ')}`}
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={trackMaps}
                    >
                      <strong>{addressParts[0]}</strong>
                      {addressParts.length > 1 && <>{' '}<span>{addressParts.slice(1).join(', ')}</span></>}
                    </a>
                  )}
                  {meters !== null && (
                    <p className={styles.rdVMeta}>
                      <strong data-spot-distance="">{distanceLabel(Math.round(meters), loc)}</strong>
                      {walkingTime && ` · ${loc === 'en' ? 'about' : 'ca.'} ${walkingTime} ${t('map.walkMinutes')}`}
                    </p>
                  )}
                </div>
                <RouteChooser spot={r} />
              </div>
            </div>
            {plannedTime && at && clock && (
              <p className={styles.plannedHours} data-planned-hours="">
                <strong>{visitDayLabel(dateKey(at), dateKey(clock), loc)} {plannedTime.slice(11)}</strong>
                <span>{hours === 'closed' ? (loc === 'de' ? 'Geschlossen' : 'Closed')
                  : hours ?? (loc === 'de' ? 'Keine Zeitangabe' : 'Hours unknown')}</span>
              </p>
            )}
            <VisitHours key={r._id} calendar={r} locale={loc} />
            <div className={styles.contacts}>
              <div className={styles.rdActs} data-pending={detailLoading && r.hasVisitLinks || undefined}>
                {r.menuUrl && (
                  <a
                    className="et-btn et-btn-sm et-btn-text"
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
                {r.reservationUrl && (
                  <a
                    className="et-btn et-btn-sm et-btn-text"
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
              </div>
              <div className={styles.rdMore} data-pending={detailLoading && r.hasContact || undefined}>
                {r.phone && (
                  <a aria-label={callLabel} title={callLabel} href={`tel:${r.phone.replace(/\s+/g, '')}`}>
                    <VisitIcon name="phone" />
                  </a>
                )}
                {websiteInfo?.kind === 'web' && (
                  <a
                    aria-label="Website"
                    title="Website"
                    href={websiteInfo.url}
                    target="_blank"
                    rel="noopener nofollow noreferrer"
                  >
                    <VisitIcon name="web" />
                  </a>
                )}
                {igUrl && (
                  <a
                    aria-label="Instagram"
                    href={igUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={igHandle ? `@${igHandle}` : 'Instagram'}
                  >
                    <VisitIcon name="instagram" />
                  </a>
                )}
                <ShareButton
                  key={r._id}
                  title={r.name}
                  slug={r.slug}
                  contentType="restaurant"
                  url={`${loc === 'en' ? '/en' : ''}/map?r=${encodeURIComponent(r.slug)}`}
                  icon={<VisitIcon name="share" />}
                  label={t('map.share')}
                  copiedLabel={locale === 'en' ? 'Copied' : 'Kopiert'}
                />
              </div>
            </div>
          </div>
        </div>
        {!detail && !detailLoading && <div className={styles.rdRetry}>
          <p role="status">{locale === 'en' ? 'Additional spot details are unavailable.' : 'Weitere Spotdetails sind gerade nicht verfügbar.'}</p>
          <button type="button" className="et-btn et-btn-sm" onClick={retry}>
            {locale === 'en' ? 'Retry spot details' : 'Spotdetails erneut laden'}
          </button>
        </div>}

        <MapStory key={r._id} spot={r} locale={loc} loading={detailLoading} />

        {/* INSIDER-TIPP — kleiner Zwischentitel über grossem Zitat, wie auf
            der Spot-Seite; kein Kasten. */}
        {hasTipp && (
          <section className={styles.rdTipp}>
            <h3 className={`et-label ${styles.rdSecH}`}>{t('map.insiderTip')}</h3>
            <p className={styles.rdTippText}>„{tipText}“</p>
          </section>
        )}

        <RestaurantDetailArticles articles={detail?.articles ?? []} locale={loc} />

        {!detailLoading && <RelatedSpots source={restaurant} navigation={related} locale={loc} clock={clock} />}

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

'use client';
import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { useTranslation } from '@/lib/i18n';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import sanityImageLoader from '@/lib/sanityImageLoader';
import { heartActionLabel } from '@/lib/map/heartLabel';
import RouteChooser from './RouteChooser';
import { distanceLabel, haversineDistance } from '@/lib/map/distance';
import type { UserLocation } from '@/lib/map/useUserLocation';
import type { MapRestaurant } from '@/lib/types';
import { warmSpotDetail } from './prepareSpotDetail';
import { upcomingChange, useSpotStatus } from './useSpotStatus';
import { previewLocation } from '@/lib/map/previewLocation';
import { formatMapPriceLabel } from './restaurantDetail.helpers';
import { useSwipePager } from './useSwipePager';
import { CloseIcon, HeartIcon } from './icons';
import styles from './MapExplore.module.css';
import { PhotoNotice } from './RestaurantHero';

export default function MapSpotPreview({ plannedTime, spot, location, saved, onToggleFavorite, onOpen, onClose, index, total, onPage }: {
  plannedTime?: string;
  index: number;
  total: number;
  onPage: (index: number) => void;
  location: UserLocation | null;
  saved: boolean;
  onToggleFavorite: () => void;
  spot: MapRestaurant;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en' : 'de';
  const card = useRef<HTMLDivElement>(null);
  useSwipePager(card, {
    stationary: true,
    hasPrev: index > 0,
    hasNext: index + 1 < total,
    onCommit: dir => onPage(index + (dir === 'next' ? 1 : -1)),
  });
  const status = useSpotStatus(spot, useBerlinMinute());
  const distance = location && distanceLabel(
    haversineDistance(location.lat, location.lng, spot.lat, spot.lng), locale
  );
  const isOpen = Boolean(plannedTime) || status?.isOpen;
  const change = plannedTime
    ? (locale === 'de' ? 'um ' : 'at ') + plannedTime.slice(11)
    : status?.service ? null : upcomingChange(status, locale) ?? (status?.changeAt
      ? [t(status.isOpen ? 'map.closes' : 'map.opens'), status.nextOpenDay, status.changeAt].filter(Boolean).join(' ')
      : null);
  const heartLabel = heartActionLabel(saved, locale);
  const open = useRef<HTMLButtonElement>(null);
  const meta = useMemo(() => previewLocation(spot), [spot]);
  const price = formatMapPriceLabel(spot, locale);
  useEffect(() => {
    open.current?.focus({ preventScroll: true });
  }, [spot._id]);
  return (
    <div ref={card} className={styles.preview} data-spot-preview={spot._id}
      role="group" aria-label={spot.name}
      onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        event.stopPropagation();
        onPage(index + (event.key === 'ArrowRight' ? 1 : -1));
      }}>
      <div className={styles.media}>
        {spot.photo ? (
          <img width={92} height={106} alt=""
            src={sanityImageLoader({ src: spot.photo, width: 200, quality: 75 })} />
        ) : <PhotoNotice />}
      </div>
      <div className={styles.copy}>
        <strong aria-live="polite" aria-atomic="true"
          style={{ '--name-length': Math.max(1, spot.name.length) } as CSSProperties}>
          {spot.name}
        </strong>
        {meta && <span data-preview-location="">{meta}</span>}
        {status && (
          <span data-preview-status="" data-open={isOpen || undefined}>
            <b>{!plannedTime && status.service ? status.service : t(isOpen ? 'map.open' : 'map.closed')}</b>
            {change && <span data-preview-time="">{change}</span>}
          </span>
        )}
      </div>
      <button ref={open} type="button" className={styles.open} data-preview-open=""
        aria-label={locale === 'de' ? spot.name + ' öffnen' : 'Open ' + spot.name}
        onPointerDown={event => warmSpotDetail(spot, event)} onClick={onOpen} />
      <div className={styles.actions}>
        {distance ? <span data-spot-distance="">{distance}</span> : price && <span>{price}</span>}
        <RouteChooser spot={spot} preview />
      </div>
      <button type="button" className={styles.heart} data-preview-heart=""
        aria-label={heartLabel} aria-pressed={saved} onClick={onToggleFavorite}>
        <HeartIcon filled={saved} />
      </button>
      <button type="button" className={styles.close} data-preview-close=""
        aria-label={locale === 'de' ? 'Vorschau schließen' : 'Close preview'} onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}

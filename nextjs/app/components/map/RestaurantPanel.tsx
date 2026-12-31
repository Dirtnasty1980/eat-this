'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { heartActionLabel, heartCountShort } from '@/lib/map/heartLabel';
import { useHeartCount } from '@/lib/map/useHeartCount';
import { normalizeName } from '@/lib/normalizeName';
import type { MapRestaurant } from '@/lib/types';
import { CloseIcon, HeartIcon } from './icons';
import { pendingStreetLayer } from './loadStreetLayer';
import styles from './RestaurantPanel.module.css';

export function RestaurantBack({ label, onBack }: { label: string; onBack?: () => void }) {
  return (
    <button type="button" className={styles.close} data-map-back="" aria-label={label} onClick={onBack}>
      <CloseIcon />
    </button>
  );
}

interface Props {
  restaurant: MapRestaurant;
  locale: string;
  handle: ReactNode;
  backLabel: string;
  onBack: () => void;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  children: ReactNode;
}

function Favorite({ restaurant, locale, isFavorite, onToggleFavorite }: Pick<Props, 'restaurant' | 'locale' | 'isFavorite' | 'onToggleFavorite'>) {
  const { count } = useHeartCount(restaurant._id, pendingStreetLayer);
  const number = heartCountShort(count, locale);
  const action = heartActionLabel(isFavorite, locale);
  const unit = locale === 'en' ? (count === 1 ? 'heart' : 'hearts') : (count === 1 ? 'Herz' : 'Herzen');
  return (
    <button type="button" className={styles.favorite} aria-pressed={isFavorite}
      aria-label={number ? `${action} · ${number} ${unit}` : action} onClick={onToggleFavorite}>
      {number && <span>{number}</span>}
      <HeartIcon filled={isFavorite} />
    </button>
  );
}

// Keep the grip and actions mounted while the gallery and article load.
export default function RestaurantPanel({ restaurant, locale, handle, backLabel, onBack, isFavorite, onToggleFavorite, children }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = bar.current!;
    const panel = node.parentElement!;
    // Portrait phones scroll the document, larger screens scroll the article.
    const update = () => {
      const title = panel.querySelector('[data-detail-hero] h2');
      node.toggleAttribute('data-compact', !!title && title.getBoundingClientRect().bottom <= node.getBoundingClientRect().bottom);
    };
    const onScroll = (event: Event) => {
      if (event.target === document || (event.target instanceof Element && event.target.matches('[data-detail-scroll]'))) update();
    };
    update();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', update);
    };
  }, [restaurant._id]);
  return (
    <div className={styles.panel} role="dialog" aria-label={restaurant.name} data-restaurant-panel="">
      <div ref={bar} className={styles.header} data-restaurant-header="">
        {handle}
        <div className={styles.bar} data-restaurant-bar="">
          <span className={styles.title} aria-hidden="true">{normalizeName(restaurant.name)}</span>
          <Favorite key={restaurant._id} restaurant={restaurant} locale={locale}
            isFavorite={isFavorite} onToggleFavorite={onToggleFavorite} />
          <RestaurantBack label={backLabel} onBack={onBack} />
        </div>
      </div>
      {children}
    </div>
  );
}

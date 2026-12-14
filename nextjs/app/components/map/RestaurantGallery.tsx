'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { usePhotoRail } from './usePhotoRail';
import { rememberedSpotPhotoIndex, rememberSpotPhoto } from '@/lib/map/spotGallery';
import type { RestaurantGalleryImage } from '@/lib/map/useRestaurantDetail';
import { useTranslation } from '@/lib/i18n';
import { detailPhotoSources } from '@/lib/map/spotPhoto';
import styles from './RestaurantDetail.module.css';

const RestaurantGalleryLightbox = dynamic(() => import('./RestaurantGalleryLightbox'), { ssr: false });

interface Props {
  images: RestaurantGalleryImage[];
  restaurantName: string;
  slug: string;
}

/* Liste und Galerie teilen die zuletzt angesehene Fotoposition je Spot. */
export default function RestaurantGallery({ images, restaurantName, slug }: Props) {
  const { t } = useTranslation();
  // Mount on the first click and keep the portal through its exit animation.
  const [openIndex, setOpenIndex] = useState<number | null>();
  const usable = images.filter((img) => img.thumb && img.full);
  const multiple = usable.length > 1;
  const { railRef, page, scrollToPage, handlers } = usePhotoRail(usable.length, {
    // Das Foto, das zuletzt in der Liste (oder hier) zu sehen war.
    startPage: rememberedSpotPhotoIndex(slug, usable),
    onPage: (next) => rememberSpotPhoto(slug, usable[next]),
  });

  if (!usable.length) return null;

  return (
    <>
      <div
        ref={railRef}
        className={styles.rdHeroPhotos}
        data-h-scroll
        role="region"
        aria-label={`${restaurantName}: ${t('map.photos')}`}
        {...handlers}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const next = Math.max(
            0,
            Math.min(usable.length - 1, page + (event.key === 'ArrowRight' ? 1 : -1))
          );
          scrollToPage(next);
          railRef.current
            ?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus({ preventScroll: true });
        }}
      >
        {usable.map((img, index) => (
          <button
            key={img._key}
            type="button"
            className={styles.rdHeroPhoto}
            onClick={() => setOpenIndex(index)}
            aria-label={`${restaurantName}: ${t('map.photos')} ${index + 1}/${usable.length}`}
          >
            <img
              {...detailPhotoSources(img.full)}
              fetchPriority={index === page ? 'high' : 'low'}
              alt={img.alt ?? restaurantName}
              draggable={false}
              /* Die Nachbarbilder müssen schon da sein, wenn der Finger sie
                 hereinzieht — `lazy` lädt in einem Querscroller erst, wenn
                 das Bild sichtbar wird, und man wischt in eine leere Fläche.
                 Der Wechsel lazy → eager stößt das Laden sofort an. */
              loading={Math.abs(index - page) <= 1 ? 'eager' : 'lazy'}
              decoding="async"
            />
          </button>
        ))}
      </div>
      {multiple && (
        <>
          <span className={styles.rdHeroPhotoDots} aria-hidden="true">
            {usable.map((img, index) => (
              <span
                key={img._key}
                className={index === page ? styles.rdHeroPhotoDotOn : styles.rdHeroPhotoDot}
              />
            ))}
          </span>
          <span className={styles.rdHeroPhotoLive} aria-live="polite" aria-atomic="true">
            {`${t('map.photos')} ${page + 1}/${usable.length}`}
          </span>
        </>
      )}
      {openIndex !== undefined && (
        <RestaurantGalleryLightbox
          images={usable}
          startIndex={openIndex}
          onClose={() => setOpenIndex(null)}
          restaurantName={restaurantName}
        />
      )}
    </>
  );
}

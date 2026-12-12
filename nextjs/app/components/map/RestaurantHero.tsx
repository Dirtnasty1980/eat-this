import { useRef, type ReactNode, type Ref } from 'react';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { normalizeName } from '@/lib/normalizeName';
import { useInkSafeLeading } from '@/lib/dom/inkSafeLeading';
import type { MapRestaurant } from '@/lib/types';
import type { DetailOrigin } from '@/lib/map/phoneSheetSnaps';
import { detailPhotoSources } from '@/lib/map/spotPhoto';
import { BackIcon } from './icons';
import styles from './RestaurantHero.module.css';

interface Props {
  restaurant: MapRestaurant;
  locale: string;
  closeTarget: DetailOrigin;
  onClose: () => void;
  backRef?: Ref<HTMLButtonElement>;
  previewPhoto?: string | null;
  gallery?: ReactNode;
  children?: ReactNode;
}

/** The map already knows the spot name and cover when the visitor picks it. */
export default function RestaurantHero({ restaurant, locale, closeTarget, onClose, backRef, previewPhoto, gallery, children }: Props) {
  const displayName = normalizeName(restaurant.name);
  const district = restaurant.bezirk?.name ?? restaurant.district;
  const cuisine = restaurant.cuisineType ? localizedCuisine(restaurant.cuisineType, locale === 'en' ? 'en' : 'de') : null;
  const nameRef = useRef<HTMLHeadingElement>(null);
  useInkSafeLeading(nameRef, displayName);
  const longestWord = displayName.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
  const nameMaxPx = Math.max(26, Math.min(56, Math.round(311 / (Math.max(longestWord, 1) * 0.62))));
  const backLabel =
    closeTarget === 'map'
      ? locale === 'en'
        ? 'Map'
        : 'Karte'
      : locale === 'en'
        ? 'List'
        : 'Liste';

  return (
    <header className={styles.rdHero} data-detail-hero data-paper={!previewPhoto && !gallery || undefined}>
      {previewPhoto && <img className={styles.rdHeroPreview} {...detailPhotoSources(previewPhoto)} alt="" fetchPriority="high" />}
      {gallery}
      <button ref={backRef} type="button" className={styles.rdBack} aria-label={backLabel} onClick={onClose}>
        <BackIcon />
      </button>
      {children}
      <div className={styles.rdOverlay}>
        <h2
          ref={nameRef}
          className={styles.rdNameOv}
          style={{ ['--rd-name-max' as string]: `${nameMaxPx}px` }}
        >
          <span className="et-label-title et-label-tape">{displayName}</span>
        </h2>
        <div className={styles.rdTagsOv}>
          {(district || cuisine) && (
            <span className="et-label et-label-paper et-label-tape">
              {[district, cuisine].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}

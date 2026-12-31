import { useRef, type CSSProperties, type ReactNode } from 'react';
import { nameMeasure } from '@/lib/map/spotTypography';
import { normalizeName } from '@/lib/normalizeName';
import { useInkSafeLeading } from '@/lib/dom/inkSafeLeading';
import type { MapRestaurant, OpenStatus } from '@/lib/types';
import { useTranslation } from '@/lib/i18n';
import { detailPhotoSources } from '@/lib/map/spotPhoto';
import SpotFacts from './SpotFacts';
import styles from './RestaurantHero.module.css';

export function PhotoNotice() {
  const { t } = useTranslation();
  return <span className={styles.photoNotice} data-photo-notice="" aria-hidden="true">{t('map.photosSoon')}</span>;
}

interface Props {
  restaurant: MapRestaurant;
  status?: OpenStatus | null;
  locale: string;
  pendingGallery?: boolean;
  previewPhoto?: string | null;
  gallery?: ReactNode;
}

/** The map already knows the spot name and cover when the visitor picks it. */
export default function RestaurantHero({ restaurant, status, locale, previewPhoto, pendingGallery, gallery }: Props) {
  const displayName = normalizeName(restaurant.name);
  const nameRef = useRef<HTMLHeadingElement>(null);
  useInkSafeLeading(nameRef, displayName);
  return (
    <header className={styles.rdHero} data-detail-hero>
      <div className={styles.identity}>
        <h2 ref={nameRef} className={styles.name} style={{ '--name-measure': nameMeasure(displayName) } as CSSProperties}>{displayName}</h2>
        <SpotFacts spot={restaurant} locale={locale === 'en' ? 'en' : 'de'} />
      </div>
      <div className={styles.cover} data-spot-cover="">
        {!previewPhoto && !gallery && !pendingGallery && <PhotoNotice />}
        {previewPhoto && <img className={styles.rdHeroPreview} data-multiple={restaurant.hasGallery || undefined} {...detailPhotoSources(previewPhoto)} alt="" fetchPriority="high" />}
        {gallery}
        {status && (
          <p className={`et-label ${styles.status}`} data-spot-status="" data-open={status.isOpen || undefined}>
            {status.label}
          </p>
        )}
      </div>
    </header>
  );
}

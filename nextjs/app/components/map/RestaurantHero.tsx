import { useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { normalizeName } from '@/lib/normalizeName';
import { useInkSafeLeading } from '@/lib/dom/inkSafeLeading';
import type { MapRestaurant } from '@/lib/types';
import type { DetailOrigin } from '@/lib/map/phoneSheetSnaps';
import { detailPhotoSources } from '@/lib/map/spotPhoto';
import { formatMapPriceLabel } from './restaurantDetail.helpers';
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
  cards?: ReactNode;
  children?: ReactNode;
}

/** The map already knows the spot name and cover when the visitor picks it. */
export default function RestaurantHero({ restaurant, locale, closeTarget, onClose, backRef, previewPhoto, gallery, cards, children }: Props) {
  const displayName = normalizeName(restaurant.name);
  const nameLengths = {
    '--name-length': Math.max(1, displayName.length),
    '--word-length': Math.max(1, ...displayName.split(/\s+/).map(word => word.length)),
  } as CSSProperties;
  const district = restaurant.bezirk?.name ?? restaurant.district;
  const cuisine = restaurant.cuisineType ? localizedCuisine(restaurant.cuisineType, locale === 'en' ? 'en' : 'de') : null;
  const nameRef = useRef<HTMLHeadingElement>(null);
  useInkSafeLeading(nameRef, displayName);
  const price = formatMapPriceLabel(restaurant, locale);
  const cuisineAndPrice = [cuisine, price].filter(Boolean).join(' · ');
  const meta = [district, cuisineAndPrice].filter(Boolean);
  const backLabel = locale === 'en'
    ? { map: 'Map', list: 'List', search: 'Search' }[closeTarget]
    : { map: 'Karte', list: 'Liste', search: 'Suche' }[closeTarget];

  return (
    <header className={styles.rdHero} data-detail-hero>
      <div className={styles.cover} data-paper={!previewPhoto && !gallery || undefined}>
        {previewPhoto && <img className={styles.rdHeroPreview} {...detailPhotoSources(previewPhoto)} alt="" fetchPriority="high" />}
        {gallery}
        <button ref={backRef} type="button" className={styles.rdBack} aria-label={backLabel} onClick={onClose}>
          <BackIcon />
        </button>
        {children}
      </div>
      <div className={styles.identity}>
        <div className={styles.nameBlock}>
          <h2 ref={nameRef} className={styles.name} style={nameLengths}>{displayName}</h2>
          {meta.length > 0 && (
            <p className={styles.meta}>
              {meta.map((value, i) => <span key={i}>{value}</span>)}
            </p>
          )}
        </div>
        {cards}
      </div>
    </header>
  );
}

import { createContext } from 'react';
import type { MapMustEat } from '@/lib/types';
import { Link } from '@/i18n/navigation';
import { useTranslation } from '@/lib/i18n';
import { normalizeName } from '@/lib/normalizeName';
import styles from './MustEatDetail.module.css';

export const TakeCardPreviewTap = createContext<(() => boolean) | null>(null);

export function MustEatHeading({ district, position, slotText }: {
  district?: string | null;
  position?: { index: number; count: number };
  slotText: string;
}) {
  const kicker = district
    ? `Must Eat · ${district}`
    : 'Must Eat';
  const slotWeight = slotText.replace(/\s+/g, '').length;
  /* Die Stufe hängt auch am längsten Wort: Ein Wort bricht nicht, und lange
     Versalwörter wären in der Grundgröße breiter als der Rail. */
  const longestWord = Math.max(...slotText.split(/\s+/).map((word) => word.length));
  const slotSizeClass =
    slotWeight > 22 || longestWord > 13
      ? styles.fdNameCompact
      : slotWeight > 12 || longestWord > 10
        ? styles.fdNameLong
        : '';

  return (
    <>
      {/* Kicker und Gerichtsname als ein Kopf. Der Kicker nennt den Bezirk:
          die Angabe, die verdeckt wie aufgedeckt gilt. */}
      <div className={styles.fdKickerRow} data-detail-pager>
        <p className={`et-label ${styles.fdKicker}`}>{kicker}</p>
        {position && position.count > 1 && (
          <p className={styles.fdKickerCount}>
            {position.index} / {position.count}
          </p>
        )}
      </div>
      {/* h2: Die H1 gehört der Kartenseite. */}
      <h2 className={`${styles.fdName}${slotSizeClass ? ` ${slotSizeClass}` : ''}`}>
        {slotText}
      </h2>
    </>
  );
}

export function MustEatRestaurant({ restaurant, onViewRestaurant }: {
  restaurant: MapMustEat['restaurant'];
  onViewRestaurant?: () => void;
}) {
  const { t } = useTranslation();
  const { photo, name, address, district, slug } = restaurant;
  const location = [address?.split(',')[0], district].filter(Boolean).join(' · ');
  const length = name.replace(/\s+/g, '').length;
  const size = length > 22 ? styles.fdVCompact : length > 16 ? styles.fdVLong : '';
  const row = (
    <>
      {photo && <img className={styles.fdRestPhoto} src={photo} alt="" />}
      <span className={styles.fdRestName}>
        <span className={styles.fdSr}>{t('map.inRestaurant')}</span>
        <span className={`${styles.fdV} ${size}`}>{normalizeName(name)}</span>
        {location && <span className={styles.fdK} aria-hidden="true">{location}</span>}
      </span>
    </>
  );
  return onViewRestaurant
    ? <button type="button" className={styles.fdRest} onClick={onViewRestaurant}>{row}</button>
    : <Link href={`/restaurant/${slug}`} className={styles.fdRest}>{row}</Link>;
}

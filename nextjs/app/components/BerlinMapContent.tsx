import type { LatLng } from '@/lib/buddy/geo';
import BerlinDistrictMap from './BerlinDistrictMap';
import InViewArtwork from './InViewArtwork';
import styles from './BerlinMapContent.module.css';

interface Props {
  label: string;
  activeSlug?: string;
  location?: LatLng;
  returnToDistricts?: boolean;
}

export function BerlinMapArtwork({ activeSlug, location, returnToDistricts }: Omit<Props, 'label'>) {
  const map = (
    <svg className={styles.map} data-map-view={returnToDistricts ? 'return' : undefined} viewBox="0 0 640 550" aria-hidden="true">
      <BerlinDistrictMap external={!!location} activeSlug={activeSlug} location={location} />
    </svg>
  );
  return returnToDistricts ? (
    <span className={styles.artwork}>{map}</span>
  ) : (
    <InViewArtwork className={styles.artwork}>{map}</InViewArtwork>
  );
}

export default function BerlinMapContent({ label, ...artwork }: Props) {
  return (
    <>
      <span className={styles.copy}>
        <span className={styles.title}>Berlin</span>
        <span className="et-btn et-btn-sm et-btn-square">{label}</span>
      </span>
      <BerlinMapArtwork {...artwork} />
    </>
  );
}

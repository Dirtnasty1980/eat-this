import type { LatLng } from '@/lib/buddy/geo';
import Link from './MapIntentLink';
import InViewArtwork from './InViewArtwork';
import BerlinDistrictMap from './BerlinDistrictMap';
import { PinIcon } from './map/icons';
import styles from './RestaurantSection.module.css';

interface Props {
  href: string;
  accent?: boolean;
  externalMap?: boolean;
  label: string;
  activeSlug?: string;
  location?: LatLng;
}

export default function BerlinMapLink({ href, label, activeSlug, location, accent, externalMap }: Props) {
  return (
    <Link className={styles.mapLink} href={href} rel={href.includes('?') ? 'nofollow' : undefined}>
      <InViewArtwork>
        <svg viewBox="0 0 640 550" aria-hidden="true">
          <BerlinDistrictMap external={externalMap} activeSlug={activeSlug} location={location} />
        </svg>
      </InViewArtwork>
      <span className={accent ? 'et-btn et-btn-sm et-btn-square et-btn-accent' : 'et-btn et-btn-sm et-btn-square'}>
        <PinIcon />
        {label}
      </span>
    </Link>
  );
}

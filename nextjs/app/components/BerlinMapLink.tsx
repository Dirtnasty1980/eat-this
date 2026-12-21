import type { LatLng } from '@/lib/buddy/geo';
import Link from './MapIntentLink';
import type { CSSProperties } from 'react';
import { Link as DistrictLink } from '@/i18n/navigation';
import BerlinMapContent, { BerlinMapArtwork } from './BerlinMapContent';
import styles from './BerlinMapContent.module.css';

interface Props {
  de: boolean;
  activeSlug?: string;
  href: string;
  district?: string;
  location?: LatLng;
}

export default function BerlinMapLink({ de, href, activeSlug, district, location }: Props) {
  const label = de ? 'Map öffnen' : 'Open map';
  return (
    <nav className={`${styles.inset} et-district-map`} aria-label={de ? 'Berlin-Karte' : 'Map of Berlin'}>
      <Link
        className={styles.link}
        href={href}
        rel={href.includes('?') ? 'nofollow' : undefined}
      >
        <BerlinMapContent label={label} activeSlug={activeSlug} location={location} />
        {district && <span className={styles.district}> – {district}</span>}
      </Link>
    </nav>
  );
}

export function DistrictGuideLinks({ de, hub }: {
  de: boolean;
  hub: { href: string; district: string; slug: string };
}) {
  const { district, slug, href } = hub;
  const longest = Math.max(...district.split(' ').map(word => word.length));
  return (
    <nav className={`${styles.inset} et-district-map`} aria-label={de ? 'Bezirk und Berlin-Karte' : 'District and Berlin map'}>
      <div className={styles.guide}>
        <DistrictLink className={styles.directory} href={href}>
          <span>{de ? 'Alle Spots in' : 'All spots in'}</span>
          <span className={styles.title} style={{ '--longest': longest } as CSSProperties}>{district}</span>
        </DistrictLink>
        <Link className={styles.mapLink} href={`/map?bezirk=${slug}`} rel="nofollow">
          <BerlinMapArtwork activeSlug={slug} />
          <span className="et-btn et-btn-sm et-btn-square">{de ? 'Map öffnen' : 'Open map'}</span>
        </Link>
      </div>
    </nav>
  );
}

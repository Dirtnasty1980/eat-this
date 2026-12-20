import type { LatLng } from '@/lib/buddy/geo';
import Link from './MapIntentLink';
import BerlinMapContent from './BerlinMapContent';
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

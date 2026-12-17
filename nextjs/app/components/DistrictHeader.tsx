import type { CSSProperties } from 'react';
import { Link } from '@/i18n/navigation';
import geography from '@/lib/berlin-discovery-map.json';
import { districtFrame } from '@/lib/districtFrame';
import styles from './DistrictHeader.module.css';

export default function DistrictHeader({ slug, name, title, description, locale }: {
  slug: string;
  name: string;
  title?: string;
  description: string;
  locale: 'de' | 'en';
}) {
  const de = locale === 'de';
  const area = geography.regions.find(region => region.spotSlugs.includes(slug));
  const frame = area && districtFrame(area.path);

  return <header className={styles.header} data-district-header>
    <Link className={styles.back} href="/bezirk" aria-label={de ? 'Zur Berlin-Karte' : 'Back to the Berlin map'}>Berlin</Link>
    <div className={styles.hero}>
      <div className={styles.heading}>
        <h1
          className={title ? `${styles.title} ${styles.editorialTitle}` : styles.title}
          style={title ? undefined : { '--title-fit': `${100 / (name.length * 0.68)}cqi` } as CSSProperties}
        >
          {title ?? name}
        </h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {area && frame && <svg className={styles.outline} data-district-outline={slug}
        style={{ '--district-ratio': frame.ratio, viewTransitionName: 'district-opening' } as CSSProperties}
        viewBox={frame.viewBox}
        role="img" aria-label={de ? `Umriss von ${name}` : `Outline of ${name}`}>
        <path d={area.path} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
      </svg>}
    </div>
  </header>;
}

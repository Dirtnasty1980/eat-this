import type { CSSProperties } from 'react';
import { categoryArt } from '@/lib/categoryArt';
import Image from './SiteImage';
import { Link } from '@/i18n/navigation';
import geography from '@/lib/berlin-discovery-map.json';
import { districtFrame } from '@/lib/districtFrame';
import { IssuePhoto } from './HubIssue';
import MapIntentLink from './MapIntentLink';
import styles from './HubHeader.module.css';

/** Erster Satz samt Satzzeichen; ohne Satzzeichen der ganze Text. */
function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return (match ? match[0] : text).trim();
}

export default function HubHeader({ kind, slug, name, titlePrefix, description, photos, locale }: {
  kind: 'category' | 'district';
  slug: string;
  name: string;
  titlePrefix?: string;
  description: string;
  photos: string[];
  locale: 'de' | 'en';
}) {
  const de = locale === 'de';
  const category = kind === 'category';
  const pack = category && categoryArt(slug);
  const area = !category && geography.regions.find(region => region.spotSlugs.includes(slug));
  const frame = area && districtFrame(area.path);
  // Platz für breite Großbuchstaben und den roten Punkt reservieren.
  const longestWord = Math.max(...name.split(' ').map(word => word.length));
  const titleWidth = longestWord <= 5 ? 2.75 : longestWord * .6 + .25;

  return (
    <header className={styles.header} data-district-header={!category || undefined}>
      <div className={styles.heading}>
        {category ? (
          <Link className={styles.back} href="/kategorie">{de ? 'Kategorien' : 'Categories'}</Link>
        ) : (
          <Link className={styles.back} href="/bezirk" aria-label={de ? 'Zur Berlin-Karte' : 'Back to the Berlin map'}>
            Berlin
          </Link>
        )}
        <h1 className={styles.title} tabIndex={-1} id={category ? 'category-title' : 'district-title'}
          aria-label={titlePrefix ? titlePrefix + name : undefined}
          style={{ '--title-fit': `${100 / titleWidth}cqi` } as CSSProperties}>
          {titlePrefix && <span className={styles.prefix}>{titlePrefix}</span>}{name}
          {category && <span className={styles.prefix}> in Berlin</span>}
        </h1>
        {description && <p className={styles.description}>{firstSentence(description)}</p>}
        <MapIntentLink href={`/map?${category ? 'cat' : 'bezirk'}=${slug}`} className="et-btn et-btn-square">
          {de ? 'Zur Map' : 'View map'}
        </MapIntentLink>
      </div>
      <div className={styles.prints}>
        {photos.map(src => (
          <span className={styles.print} key={src}>
            <IssuePhoto src={src} name={name} aspectRatio={1} eager
              sizes="(max-width: 639px) 48vw, (max-width: 1480px) 30vw, 440px"
              widths={[200, 320, 400, 480, 640, 800, 960]} />
          </span>
        ))}
        {pack && (
          <div className={styles.pack} data-category-pack={slug} aria-hidden="true">
            <Image src={pack} alt="" width={400} height={600} sizes="(max-width: 639px) 36vw, 260px"
              loading="eager" fetchPriority="low" />
          </div>
        )}
        {area && frame && (
          <svg className={styles.outline} data-district-outline={slug}
            style={{ viewTransitionName: 'district-opening' }} viewBox={frame.viewBox}
            role="img" aria-label={de ? `Umriss von ${name}` : `Outline of ${name}`}>
            <path d={area.path} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>
    </header>
  );
}

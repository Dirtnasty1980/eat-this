import type { CSSProperties } from 'react';
import { Link } from '@/i18n/navigation';
import geography from '@/lib/berlin-discovery-map.json';
import { districtFrame } from '@/lib/districtFrame';
import MapIntentLink from './MapIntentLink';
import styles from './HubHeader.module.css';

/** Erster Satz samt Satzzeichen; ohne Satzzeichen der ganze Text. */
function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return (match ? match[0] : text).trim();
}

// Der Titel nennt die Kategorie bereits. Nur die einleitende Ortsangabe kürzen.
function categoryIntro(text: string, name: string): string {
  if (text.slice(0, name.length).toLowerCase() !== name.toLowerCase()) return text;
  const lead = text.slice(name.length).match(/^ (?:in Berlin|im heutigen Berlin|in today's Berlin)(?:[:,] | (?=mit ))(.+)$/);
  if (!lead) return text;
  return lead[1][0].toUpperCase() + lead[1].slice(1);
}

export default function HubHeader({ kind, slug, name, titlePrefix, description, locale }: {
  kind: 'category' | 'district';
  slug: string;
  name: string;
  titlePrefix?: string;
  description: string;
  locale: 'de' | 'en';
}) {
  const de = locale === 'de';
  const category = kind === 'category';
  const intro = firstSentence(description);
  const area = !category && geography.regions.find(region => region.spotSlugs.includes(slug));
  const frame = area && districtFrame(area.path);
  // Mehrteilige Bezirksnamen dürfen umbrechen. Schmale Zeichen zählen halb.
  const lines = category ? [name] : name.split(' ');
  const titleWidth = Math.max(...lines.map(line =>
    line.length * .56 - (line.match(/[l ]/g)?.length ?? 0) * .28
  )) + .25;

  return (
    <header
      className={styles.header}
      data-district-header={category ? undefined : slug}
    >
      <div className={styles.heading}>
        {category ? (
          <Link className={styles.back} href="/kategorie">{de ? 'Kategorien' : 'Categories'}</Link>
        ) : (
          <Link className={styles.back} href="/bezirk" aria-label={de ? 'Zur Berlin-Karte' : 'Back to the Berlin map'}>
            Berlin
          </Link>
        )}
        <h1 className={`et-page-title ${styles.title}`} tabIndex={-1} id={category ? 'category-title' : 'district-title'}
          aria-label={titlePrefix ? titlePrefix + name : undefined}
          style={{ '--title-fit': `${100 / titleWidth}cqi` } as CSSProperties}>
          {titlePrefix && <span className={styles.prefix}>{titlePrefix}</span>}
          {name}
          {category && <span className={styles.prefix}> in Berlin</span>}
        </h1>
      </div>
      <div className={styles.intro}>
        {intro && <p className={styles.description}>{category ? categoryIntro(intro, name) : intro}</p>}
        <MapIntentLink href={`/map?${category ? 'cat' : 'bezirk'}=${slug}`} className="et-btn">
          {de ? 'Zur Map' : 'View map'}
        </MapIntentLink>
      </div>
      {area && frame && (
        <svg className={styles.outline} data-district-outline={slug}
          style={{ viewTransitionName: 'district-opening' }} viewBox={frame.viewBox}
          preserveAspectRatio="xMaxYMid meet" role="img" aria-label={de ? `Umriss von ${name}` : `Outline of ${name}`}>
          <path d={area.path} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </header>
  );
}

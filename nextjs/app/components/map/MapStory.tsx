import { useState } from 'react';
import { pickLocale } from '@/lib/i18n/pickLocale';
import type { MapRestaurant } from '@/lib/types';
import styles from './RestaurantDetail.module.css';

export default function MapStory({ spot, locale, loading }: {
  spot: MapRestaurant;
  locale: 'de' | 'en';
  loading: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const summary = pickLocale(spot.shortDescription, spot.shortDescriptionEn, locale)?.trim();
  const story = pickLocale(spot.description, spot.descriptionEn, locale)?.trim() || summary;
  if (!story) return loading ? (
    <div className={`${styles.rdBody} ${styles.rdBodySkel}`} aria-hidden="true">
      <span /><span /><span /><span />
    </div>
  ) : null;
  const intro = story.length > 500 && summary !== story ? summary : undefined;
  const text = intro && !expanded ? intro : story;
  return (
    <div className={styles.rdBody} data-map-story="">
      {text.split(/\n\s*\n/).map((para, idx) => <p key={idx}>{para}</p>)}
      {intro && (
        <button type="button" className="et-btn et-btn-sm et-btn-text"
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {locale === 'en' ? (expanded ? 'Show less' : 'Read more') : (expanded ? 'Weniger' : 'Weiterlesen')}
        </button>
      )}
    </div>
  );
}

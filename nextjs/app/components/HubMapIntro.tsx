'use client';

import { useEffect } from 'react';
import { warmMapAfterLoad } from './map/preloadMapSurface';
import MapIntentLink from './MapIntentLink';
import MapDemo from './MapDemo';
import styles from './HubMapIntro.module.css';

export default function HubMapIntro({ locale }: { locale: 'de' | 'en' }) {
  const de = locale === 'de';
  useEffect(warmMapAfterLoad, []);
  const mapLabel = de ? 'Map öffnen' : 'Explore the map';

  return (
    <section className={styles.section} data-hub-map-intro="" aria-labelledby="home-map-title">
      <div className={styles.header}>
        <h2 id="home-map-title" className={styles.title}>{de ? 'Wo wir essen gehen.' : 'Where we eat.'}</h2>
        <div className={styles.copy}>
          <p>
            {de
              ? 'Eine kuratierte Auswahl der Berliner Gastronomieszene. Zwischen zeitlosen Klassikern und neuen Konzepten.'
              : 'A curated selection from Berlin’s dining scene, spanning timeless classics and new concepts.'}
          </p>
        </div>
        <div className={styles.desktopCta}><MapIntentLink href="/map" className="et-btn">{mapLabel}</MapIntentLink></div>
      </div>
      <div className={styles.showcase}>
        <MapDemo locale={locale} />
        <div className={styles.cta}><MapIntentLink href="/map" className="et-btn">{mapLabel}</MapIntentLink></div>
      </div>
    </section>
  );
}

'use client';

import { useState, type MouseEvent } from 'react';
import { Link } from '@/i18n/navigation';
import { transitionToDistrictName } from '@/lib/districtMapTransition';
import DiscoveryMap from './DiscoveryMap';
import styles from './DiscoveryExplorer.module.css';

export interface DiscoveryEntry {
  slug: string;
  name: string;
  href: string;
  count: number;
}

export type MapArea = Pick<DiscoveryEntry, 'slug' | 'name'>;

export default function DiscoveryExplorer({ entries, locale }: {
  entries: DiscoveryEntry[];
  locale: 'de' | 'en';
}) {
  const de = locale === 'de';
  const [pointed, setPointed] = useState<MapArea | null>(null);

  function openName(event: MouseEvent<HTMLAnchorElement>, entry: DiscoveryEntry) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || typeof Element.prototype.animate !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const name = event.currentTarget.querySelector<HTMLElement>('[data-district-name]');
    if (name) transitionToDistrictName(name, entry.slug);
  }

  return (
    <section className={styles.explorer} aria-labelledby="discovery-title" data-discovery="bezirk">
      <h1 className={styles.title} id="discovery-title">Berlin</h1>
      <DiscoveryMap entries={entries} de={de} pointed={pointed} onPoint={setPointed} />
      <nav className={styles.directory} aria-label={de ? 'Bezirke als Liste' : 'District list'}>
        <ul className={styles.districtList}>
          {entries.map(entry => (
            <li key={entry.slug}>
              <Link
                href={entry.href}
                prefetch={false}
                className={styles.districtLink}
                data-highlighted={pointed?.slug === entry.slug}
                onClick={event => openName(event, entry)}
                onPointerEnter={() => setPointed(entry)}
                onPointerLeave={() => setPointed(null)}
                onFocus={() => setPointed(entry)}
                onBlur={() => setPointed(null)}
              >
                <span data-district-name="">{entry.name}</span>
                <span className={styles.count}>{entry.count} {entry.count === 1 ? 'Spot' : 'Spots'}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}

'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { transitionToDistrict, transitionToDistrictName } from '@/lib/districtMapTransition';
import { DISTRICT_PATHS } from '@/lib/home/districtPaths';
import MapIntentLink from './MapIntentLink';
import styles from './HomeDistricts.module.css';

const districts = [['mitte','Mitte'], ['kreuzberg','Kreuzberg'], ['neukoelln','Neukölln'], ['wedding','Wedding'], ['schoeneberg','Schöneberg'], ['prenzlauer-berg','Prenzlauer Berg'], ['charlottenburg','Charlottenburg'], ['friedrichshain','Friedrichshain']];
/** So lange bleibt ein Bezirk markiert, bevor die Markierung weiterzieht. */
const STEP_MS = 2200;

/**
 * Die Bezirke der Startseite. Auf der Karte wandert die rote Fläche fortlaufend
 * von Bezirk zu Bezirk der Liste, der Name daneben wird mit rot. Zeigt jemand
 * auf einen Namen oder eine Fläche, hält sie dort an. Ein Name wird zum Titel der
 * Bezirksseite, eine Kartenfläche zum Umriss. Für Tastatur und Screenreader stehen
 * die Namen zur Verfügung. Die Karte ist für Screenreader ausgeblendet.
 */
export default function HomeDistricts({ locale }: { locale: 'de' | 'en' }) {
  const mapId = useId();
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState<number | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const opening = useRef(false);
  const router = useRouter();

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || held !== null) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    const run = (on: boolean) => {
      window.clearInterval(timer);
      timer = on ? window.setInterval(() => setActive((index) => (index + 1) % districts.length), STEP_MS) : 0;
    };
    const io = new IntersectionObserver(([entry]) => run(entry.isIntersecting));
    io.observe(section);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, [held]);

  useEffect(() => {
    const reset = (event: PageTransitionEvent) => { if (event.persisted) opening.current = false; };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const shown = held ?? active;
  const release = (index: number) => { setActive(index); setHeld(null); };
  const hold = (index: number) => ({
    onPointerEnter: () => setHeld(index),
    onPointerLeave: () => release(index),
    onPointerCancel: () => release(index),
    onFocus: () => setHeld(index),
    onBlur: () => release(index),
  });
  const openMap = (event: MouseEvent<HTMLAnchorElement>, slug: string, index: number) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const path = document.getElementById(`${mapId}-${slug}`);
    if (!(path instanceof SVGPathElement)) return;
    event.preventDefault();
    if (opening.current) return;
    opening.current = true;
    setHeld(index);
    const go = () => router.push(`/bezirk/${slug}`);
    if (typeof document.startViewTransition !== 'function'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { go(); return; }
    transitionToDistrict(path, slug, go, getComputedStyle(path).fill);
  };
  const link = ([slug, name]: string[], index: number) => (
    <Link key={slug} href={`/bezirk/${slug}`} data-active={index === shown || undefined}
      {...hold(index)} onClick={event => transitionToDistrictName(event, slug)}>{name}</Link>
  );

  return (
    <section ref={sectionRef} className={styles.section} data-hub-districts="" aria-label={locale === 'de' ? 'Berlin entdecken' : 'Explore Berlin'}>
      <div className={styles.map} data-districts-map="">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pics/home/berlin.svg?v=2" width={640} height={550} alt={locale === 'de' ? 'Die Berliner Bezirke' : 'Berlin districts'} loading="lazy" />
        <svg className={styles.marks} viewBox="0 0 640 550" preserveAspectRatio="none" aria-hidden="true">
          {districts.map(([slug], index) => (
            <Link key={slug} href={`/bezirk/${slug}`} tabIndex={-1}
              onPointerEnter={() => { setHeld(index); router.prefetch(`/bezirk/${slug}`); }}
              onPointerLeave={() => release(index)}
              onPointerCancel={() => release(index)}
              onClick={event => openMap(event, slug, index)}>
              <path id={`${mapId}-${slug}`} d={DISTRICT_PATHS[slug]} fillRule="evenodd" data-active={index === shown || undefined} />
            </Link>
          ))}
        </svg>
        {/* Only the paper moves. Hit areas and the zoom origin stay on the map. */}
        <svg className={styles.pieces} viewBox="0 0 640 550" preserveAspectRatio="none" aria-hidden="true">
          {districts.map(([slug], index) => (
            <use key={slug} href={`#${mapId}-${slug}`} data-raised={index === held || undefined} />
          ))}
        </svg>
      </div>
      <div className={styles.content}>
        <div className={styles.large} data-districts-large="">{districts.slice(0,4).map(link)}</div>
        <div className={styles.small} data-districts-small="">{districts.slice(4).map((district, index) => link(district, index + 4))}</div>
        <MapIntentLink href="/map" className="et-btn">{locale === 'de' ? 'Map öffnen' : 'Explore the map'}</MapIntentLink>
      </div>
    </section>
  );
}

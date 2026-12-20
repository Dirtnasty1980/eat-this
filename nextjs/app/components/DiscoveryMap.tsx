import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import gsap from 'gsap';
import { Link, useRouter } from '@/i18n/navigation';
import geography from '@/lib/berlin-discovery-map.json';
import type { DiscoveryEntry, MapArea } from './DiscoveryExplorer';
import styles from './DiscoveryExplorer.module.css';
import { districtMapReady, districtOutsideViewport, transitionToDistrict } from '@/lib/districtMapTransition';

const FULL_VIEW = '0 0 640 550';

export interface DistrictMapHandle {
  openDistrict(event: React.MouseEvent<HTMLAnchorElement>, entry: DiscoveryEntry): void;
}

export default function DiscoveryMap({ ref, entries, de, pointed, onPoint }: {
  ref: React.Ref<DistrictMapHandle>;
  entries: DiscoveryEntry[];
  de: boolean;
  pointed: MapArea | null;
  onPoint: (area: MapArea | null) => void;
}) {
  const router = useRouter();
  const svg = useRef<SVGSVGElement>(null);
  const entrance = useRef<gsap.core.Tween | null>(null);
  const transition = useRef<gsap.core.Timeline | null>(null);
  const opening = useRef(false);
  const [selected, setSelected] = useState<string | null>(null);
  const entriesBySlug = new Map(entries.map(entry => [entry.slug, entry]));

  useEffect(() => {
    const surface = svg.current?.closest<HTMLElement>('[data-discovery]');
    if (!surface) return;
    let width = window.innerWidth;
    const reserveHeight = () => {
      surface.style.removeProperty('--discovery-mobile-min-height');
      if (window.matchMedia('(max-width: 767px)').matches) {
        // Freeze the initial large viewport height: browser bars must neither
        // reveal the footer nor move it. A width change recalculates for rotation.
        surface.style.setProperty('--discovery-mobile-min-height', getComputedStyle(surface).minHeight);
      }
    };
    reserveHeight();
    const resize = () => {
      if (window.innerWidth === width) {
        const reserved = parseFloat(surface.style.getPropertyValue('--discovery-mobile-min-height'));
        if (!Number.isFinite(reserved) || window.innerHeight <= reserved) return;
      }
      width = window.innerWidth;
      reserveHeight();
    };
    const restoreHeight = (event: PageTransitionEvent) => {
      if (event.persisted) reserveHeight();
    };
    window.addEventListener('resize', resize);
    window.addEventListener('pageshow', restoreHeight);
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pageshow', restoreHeight);
      surface.style.removeProperty('--discovery-mobile-min-height');
    };
  }, []);

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    districtMapReady();
    // Only decorative boundaries fade. Links and the Berlin silhouette are
    // already visible and usable in the server-rendered page.
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      entrance.current = gsap.fromTo(element.querySelector('[data-map-boundaries]'),
        { opacity: 0 }, { opacity: 1, duration: 1.4, ease: 'power1.out', clearProps: 'opacity' });
    });
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finish = () => { if (motion.matches) transition.current?.progress(1); };
    const restore = () => {
      transition.current?.revert();
      transition.current = null;
      element.setAttribute('viewBox', FULL_VIEW);
      opening.current = false;
      setSelected(null);
      onPoint(null);
    };
    const cancelZoom = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && transition.current && opening.current) restore();
    };
    window.addEventListener('keydown', cancelZoom);
    motion.addEventListener('change', finish);
    window.addEventListener('pageshow', restore);
    return () => {
      media.revert();
      transition.current?.kill();
      window.removeEventListener('keydown', cancelZoom);
      motion.removeEventListener('change', finish);
      window.removeEventListener('pageshow', restore);
    };
  }, [onPoint]);

  function pointAt(entry: MapArea) {
    if (opening.current) return;
    onPoint(entry);
    const link = entriesBySlug.get(entry.slug);
    if (link) router.prefetch(link.href);
  }

  function leaveArea(event: React.PointerEvent) {
    if (event.pointerType === 'mouse' && !opening.current) onPoint(null);
  }

  function openDistrict(event: React.MouseEvent<HTMLAnchorElement>, entry: DiscoveryEntry) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const element = svg.current;
    const area = element?.querySelector(`[data-map-entry="${CSS.escape(entry.slug)}"]`);
    const path = area?.querySelector('path');
    if (!element || !path) return;
    event.preventDefault();
    if (opening.current) return;
    opening.current = true;
    onPoint(entry);
    setSelected(entry.slug);
    const go = () => router.push(entry.href);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { go(); return; }

    entrance.current?.progress(1);
    if (typeof document.startViewTransition === 'function') {
      transitionToDistrict(path, entry.slug, go, 'var(--et-red)', event.currentTarget);
      return;
    }
    if (area !== event.currentTarget && districtOutsideViewport(path.getBoundingClientRect())) {
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    const bounds = path.getBBox();
    const width = Math.max(bounds.width, bounds.height * 640 / 550) * 1.65;
    const height = width * 550 / 640;
    const camera = { x: 0, y: 0, width: 640, height: 550 };
    const others = Array.from(element.querySelectorAll('[data-map-area]'))
      .filter(other => other !== area);
    transition.current = gsap.timeline({ onComplete: go })
      .to(others, { opacity: 0.12, duration: 0.28, ease: 'power1.out' }, 0)
      .to(element.querySelectorAll('[data-map-silhouette], [data-map-boundaries]'),
        { opacity: 0, duration: 0.25 }, 0)
      .to(camera, {
        x: bounds.x + bounds.width / 2 - width / 2,
        y: bounds.y + bounds.height / 2 - height / 2,
        width, height, duration: 0.55, ease: 'power2.inOut',
        onUpdate: () => element.setAttribute('viewBox', `${camera.x} ${camera.y} ${camera.width} ${camera.height}`),
      }, 0);
  }

  useImperativeHandle(ref, () => ({ openDistrict }));

  const current = pointed && entriesBySlug.get(pointed.slug);
  return (
    <div className={styles.mapSection} data-map-opening={Boolean(selected)}>
      <nav aria-label={de ? 'Alle Bezirke' : 'All districts'}>
        <svg ref={svg} viewBox={FULL_VIEW} className={styles.geography} role="group"
          aria-label={de ? 'Berlin-Karte' : 'Map of Berlin'} data-map-view="overview"
          onBlur={(event) => {
            if (!opening.current && !event.currentTarget.contains(event.relatedTarget as Node | null)) onPoint(null);
          }}>
          <path d={geography.outline} className={styles.cityFill} fillRule="evenodd" data-map-silhouette />
          {geography.regions.map(area => {
            const entry = area.spotSlugs.map(slug => entriesBySlug.get(slug)).find(Boolean);
            const path = <path d={area.path} fillRule="evenodd" vectorEffect="non-scaling-stroke" />;
            if (!entry) return (
              <g key={area.slug} className={styles.region} role="button" tabIndex={0}
                data-map-area={area.slug} data-highlighted={pointed?.slug === area.slug}
                aria-label={area.name}
                onPointerEnter={() => pointAt(area)} onPointerLeave={leaveArea} onFocus={() => pointAt(area)}
                onClick={() => pointAt(area)}
                onKeyDown={event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  pointAt(area);
                }}
              >{path}</g>
            );
            return <Link key={area.slug} href={entry.href} prefetch={false}
              aria-label={entry.name} data-map-area={area.slug} data-map-entry={entry.slug}
              data-highlighted={pointed?.slug === entry.slug} data-selected={selected === entry.slug}
              className={styles.region}
              onPointerEnter={() => pointAt(entry)} onPointerLeave={leaveArea} onFocus={() => pointAt(entry)}
              onClick={event => openDistrict(event, entry)}>{path}</Link>;
          })}
          <g className={styles.boundaries} data-map-boundaries aria-hidden="true">
            {geography.regions.map(area => <path key={area.slug} d={area.path}
              fillRule="evenodd" vectorEffect="non-scaling-stroke" />)}
          </g>
          <path d={geography.outline} className={styles.cityBoundary} fillRule="evenodd"
            vectorEffect="non-scaling-stroke" data-map-silhouette aria-hidden="true" />
        </svg>
      </nav>
      <p className={styles.mapStatus} id="discovery-announcement" role="status">
        {pointed && <>{pointed.name} · {current
          ? `${current.count} ${current.count === 1 ? 'Spot' : 'Spots'}`
          : de ? 'Noch keine Spots' : 'No spots yet'}</>}
      </p>
    </div>
  );
}

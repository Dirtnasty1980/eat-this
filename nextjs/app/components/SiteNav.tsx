'use client';

import { useEffect, useRef, useState } from 'react';
import { appScroller } from '@/lib/dom/appScroller';
import { useTranslation } from '@/lib/i18n';
import { Link, usePathname } from '@/i18n/navigation';
import { warmHomeMap, warmMapAfterLoad } from './map/preloadMapSurface';
import MapIntentLink from './MapIntentLink';
import styles from './SiteNav.module.css';

function pageSlugFromPath(path: string): string {
  if (path === '/') return 'start';
  if (path.startsWith('/news/') && path.length > 6) return 'news-article';
  return path.replace(/^\//, '').split('/')[0];
}

export default function SiteNav() {
  const { t, lang } = useTranslation();
  const pathname = usePathname();
  const activePage = pageSlugFromPath(pathname);
  const [prefetchHome, setPrefetchHome] = useState(false);
  const [prefetchMap, setPrefetchMap] = useState(false);
  useEffect(() => {
    if (activePage !== 'start') return;
    return warmMapAfterLoad(() => warmHomeMap(() => setPrefetchMap(true)));
  }, [activePage]);
  const reading = activePage === 'news-article' || activePage === 'restaurant';
  const progressRef = useRef<HTMLSpanElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!reading) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const scroller = appScroller();
      const top = scroller ? scroller.scrollTop : window.scrollY;
      const content = document.querySelector<HTMLElement>('[data-reading-content]');
      const viewBottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
      const distance = content
        ? top + content.getBoundingClientRect().bottom - viewBottom
        : scroller
        ? scroller.scrollHeight - scroller.clientHeight
        : document.documentElement.scrollHeight - window.innerHeight;
      const progress = distance > 0 ? Math.min(1, Math.max(0, top / distance)) : 0;
      const bar = progressRef.current;
      if (!bar) return;
      bar.style.clipPath = `inset(0 ${(1 - progress) * 100}% 0 0)`;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    const content = document.querySelector('main');
    if (content) observer.observe(content);
    update();
    return () => {
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [pathname, reading]);

  // Keep the html[data-active-page] attribute in sync with the current
  // route. The bootstrap script in app/[locale]/layout.tsx sets this on
  // initial load, but client-side navigation doesn't re-run that script,
  // which is why CSS selectors like [data-active-page="map"] would not
  // apply when navigating from /start → /map. Mirror activePage to the
  // html element on every route change.
  useEffect(() => {
    document.documentElement.setAttribute('data-active-page', activePage);
  }, [activePage]);

  useEffect(() => {
    const navbar = document.getElementById('navbar');
    if (navbar) navbar.dataset.visibility = 'visible';
    if (!navbar || activePage === 'map' || reading) return;

    const media = window.matchMedia('(max-width: 767.98px)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scrollTop = () => Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
    let anchor = scrollTop();
    let frame = 0;
    let collapseTimer: number | undefined;

    function setVisible(visible: boolean) {
      if (!navbar || (navbar.dataset.visibility === 'visible') === visible) return;
      window.clearTimeout(collapseTimer);
      if (visible) {
        delete navbar.dataset.leaving;
        navbar.dataset.visibility = 'visible';
      } else if (reduced.matches) {
        navbar.dataset.visibility = 'collapsed';
      } else {
        navbar.dataset.leaving = '';
        navbar.dataset.visibility = 'hidden';
        // Safari's status bar releases its tint at the start of the exit.
        // Keep the bar mounted offscreen, so a reversal never needs a layout flush.
        collapseTimer = window.setTimeout(() => {
          navbar.dataset.visibility = 'collapsed';
          delete navbar.dataset.leaving;
        }, 300);
      }
    }
    const apply = () => {
      frame = 0;
      if (!media.matches) return;
      const y = scrollTop();
      // Count small movements from the last direction change. A threshold
      // per frame misses slow drags and high-refresh-rate swipes.
      const visible = navbar.dataset.visibility === 'visible';
      anchor = visible ? Math.min(anchor, y) : Math.max(anchor, y);
      if (y <= 24 || (!visible && anchor - y >= 12)) {
        setVisible(true);
        anchor = y;
      } else if (visible && y >= 48 && y - anchor >= 12) {
        setVisible(false);
        anchor = y;
      }
    };
    const onScroll = () => {
      if (!frame && media.matches) frame = requestAnimationFrame(apply);
    };
    const onMediaChange = () => {
      setVisible(true);
      anchor = scrollTop();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    media.addEventListener('change', onMediaChange);
    return () => {
      window.removeEventListener('scroll', onScroll);
      media.removeEventListener('change', onMediaChange);
      cancelAnimationFrame(frame);
      window.clearTimeout(collapseTimer);
      navbar.dataset.visibility = 'visible';
      delete navbar.dataset.leaving;
    };
  }, [activePage, reading]);

  return (
    <>
      <a href="#main-content" className="skip-link">
        {t('a11y.skip')}
      </a>
      <nav ref={navRef} className={styles.nav} id="navbar" data-nav-page={activePage} data-visibility="visible">
        {reading && <span ref={progressRef} className={styles.readingProgress} aria-hidden="true" data-reading-progress="" />}
        {/* Left: map text */}
        <div className={`${styles.actions} ${styles.actionsStart}`}>
          <MapIntentLink href="/map" prefetch={activePage === 'start' && prefetchMap} className={styles.control} id="navMapBtn" aria-label="Map">
            <span className={styles.word}>map</span>
          </MapIntentLink>
        </div>
        {/* Center: Logo */}
        <div className={styles.home}>
          {/* The home hero observes this header to reveal its logo after scrolling. */}
          <Link href="/" className={styles.logo} aria-label="Eat This — Start" data-nav-logo=""
            prefetch={prefetchHome ? null : false}
            onPointerEnter={() => setPrefetchHome(true)}
            onPointerDown={() => setPrefetchHome(true)}
            onFocus={() => setPrefetchHome(true)}
          >
            <span className={styles.logoImg} aria-hidden="true" />
          </Link>
        </div>
        {/* Right: menu text (News lives in the drawer) */}
        <div className={`${styles.actions} ${styles.actionsEnd}`}>
          <button
            type="button"
            className={styles.control}
            id="burgerBtn"
            aria-label={lang === 'de' ? 'Menü' : 'Menu'}
            suppressHydrationWarning
            aria-controls="burgerDrawer"
            aria-expanded="false"
          >
            <span className={styles.word}>{lang === 'de' ? 'menü' : 'menu'}</span>
          </button>
        </div>
      </nav>
    </>
  );
}

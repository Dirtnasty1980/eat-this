'use client';
import { useEffect } from 'react';

/**
 * Hard navigations to /#<id> (e.g. #hub-fragremy or #hub-starter)
 * can scroll to the anchor before client
 * islands finish settling the page, leaving the user above the target.
 * Re-scroll a few times over the first ~700ms to track layout changes; bail the
 * moment the user scrolls themselves.
 */
export default function HubHashScroll() {
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.length < 2) return;
    const id = decodeURIComponent(hash.slice(1));
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
    };
    window.addEventListener('wheel', cancel, { passive: true, once: true });
    window.addEventListener('touchstart', cancel, { passive: true, once: true });
    window.addEventListener('keydown', cancel, { once: true });

    const scroll = () => {
      if (cancelled) return;
      const el = document.getElementById(id);
      if (!el) return;
      // Repeated smooth scrolls can interrupt one another in mobile WebKit.
      if (id === 'hub-fragremy') {
        const nav = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        const fits = el.offsetHeight + nav <= window.innerHeight;
        const portraitOnTop = window.matchMedia('(max-width: 599.98px) and (orientation: portrait)').matches;
        el.scrollIntoView({ behavior: 'instant', block: fits || portraitOnTop ? 'start' : 'end' });
      } else {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    };
    const timers = [0, 120, 300, 550, 800].map((d) => setTimeout(scroll, d));
    const raf = requestAnimationFrame(scroll);
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
      window.removeEventListener('keydown', cancel);
    };
  }, []);
  return null;
}

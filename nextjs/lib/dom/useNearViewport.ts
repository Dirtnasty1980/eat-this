'use client';

import { useEffect, useState, type RefObject } from 'react';
import { appScroller } from './appScroller';

/** Upgrade the server preview once, shortly before it scrolls into view. */
export function useNearViewport(target: RefObject<HTMLElement | null>, enabled = true) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled || ready) return;
    if (typeof IntersectionObserver === 'undefined') {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setReady(true);
      observer.disconnect();
    }, { root: appScroller(), rootMargin: '300px 0px' });
    if (target.current) observer.observe(target.current);
    return () => observer.disconnect();
  }, [enabled, ready, target]);

  return ready;
}

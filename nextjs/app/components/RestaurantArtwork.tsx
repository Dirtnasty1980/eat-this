'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export default function RestaurantArtwork({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const artwork = ref.current;
    if (!artwork || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.4) artwork.setAttribute('data-in-view', '');
      else if (!entry.isIntersecting) artwork.removeAttribute('data-in-view');
    }, { threshold: [0, 0.4] });
    observer.observe(artwork);
    return () => observer.disconnect();
  }, []);

  return <span ref={ref}>{children}</span>;
}

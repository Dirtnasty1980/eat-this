'use client';

import { useEffect, useRef, type ComponentPropsWithoutRef } from 'react';

export default function InViewArtwork({ once, ...props }: ComponentPropsWithoutRef<'span'> & { once?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const artwork = ref.current;
    if (!artwork || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.4) {
        artwork.setAttribute('data-in-view', '');
        if (once) observer.disconnect();
      } else if (!entry.isIntersecting) artwork.removeAttribute('data-in-view');
    }, { threshold: [0, 0.4] });
    observer.observe(artwork);
    return () => observer.disconnect();
  }, [once]);

  return <span ref={ref} {...props} />;
}

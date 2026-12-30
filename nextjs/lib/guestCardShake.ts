'use client';

// Entspricht der Animation von .mustEatCardTapping im Must-Eat-Detail.
export const GUEST_SHAKE_MS = 520;

/** Ohne Bewegung wäre die Wartezeit ein toter Moment — dann sofort öffnen. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

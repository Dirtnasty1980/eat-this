'use client';

import { PHONE_MEDIA } from '@/lib/map/cityOverview';
import { canWarmMap } from '@/lib/map/canWarmMap';

// Share the overview import with the speculative download.
export function loadMapOverview() {
  return import(/* webpackChunkName: "map-overview" */ './MapOverview');
}

// Navigation retries the controller import if speculation fails.
export function preloadMapPage() {
  void import(/* webpackChunkName: "map-controller" */ '../MapSection').catch(() => {});
  void preloadMapSurface();
}

let mapSurfacePromise: Promise<void> | null = null;

/**
 * Warm the 2D overview chunk when the user shows intent: hover, focus or
 * touch on a map link (see MapIntentLink).
 *
 * Resolves when the attempt is over, successfully or not, and never rejects. A
 * preload is a bet: if the chunk request dies (a flaky connection, or a deploy
 * that rotated the chunk hashes while this document stayed open), the
 * navigation imports MapOverview again and is the right place to fail
 * loudly. Two things must not happen here:
 *
 *   - The rejection escaping. The caller fires and forgets with `void`, so a
 *     dead chunk request would be an unhandled rejection: a ChunkLoadError
 *     overlay in dev and Sentry noise in production, for a fetch nobody was
 *     waiting on.
 *   - The failure being cached. `??=` only tests for null, so one dead
 *     request would pin a rejected promise here for the rest of the session.
 *     On failure the slot is cleared so the next intent retries; on success
 *     it stays, and the webpack runtime holds the module anyway.
 *
 * Deliberately `Promise<void>`: nothing is handed back, so no later caller can
 * mistake "the attempt finished" for "the module is here".
 */
export function preloadMapSurface(): Promise<void> {
  mapSurfacePromise ??= loadMapOverview().then(
    () => undefined,
    () => {
      mapSurfacePromise = null;
    }
  );
  return mapSurfacePromise;
}

export function warmHomeMap(prefetchRoute: () => void) {
  preloadMapPage();
  if (!window.matchMedia?.(PHONE_MEDIA).matches) return;
  prefetchRoute();
  void import('./loadStreetLayer').then(({ warmPhoneFiles }) => {
    if (!document.hidden && navigator.onLine && canWarmMap()) warmPhoneFiles();
  }).catch(() => {});
}

/** Leave the connection to the home artwork. Explicit navigation always
 * loads both modules, even when automatic speculation is disabled. */
export function warmMapAfterLoad(warmSurface: () => void, delay = 1200) {
  if (!canWarmMap()) return;
  let idle: number | undefined;
  let timer: number | undefined;
  const warm = () => {
    if (!document.hidden && navigator.onLine && canWarmMap()) warmSurface();
  };
  const schedule = () => {
    if (window.requestIdleCallback) idle = window.requestIdleCallback(warm);
    else timer = window.setTimeout(warm, delay);
  };
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
  return () => {
    window.removeEventListener('load', schedule);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    window.clearTimeout(timer);
  };
}

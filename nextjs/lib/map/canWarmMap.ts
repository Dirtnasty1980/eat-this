import { isPhoneViewport } from './viewport';

function network() {
  return (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
  }).connection;
}

// Once the visitor has opened the map, a 3G estimate alone shouldn't
// leave a phone on the overview until the first gesture.
export function canLoadStreets() {
  const connection = network();
  return !connection?.saveData && !/^(slow-2g|2g)$/.test(connection?.effectiveType ?? '');
}

// The standalone loader and the React bundle have separate module caches.
// A browser can expose WebGL2RenderingContext but deny context creation.
declare global {
  interface Window { mapWebGL2Available?: boolean }
}

export function checkStreetSupport() {
  if (window.mapWebGL2Available !== undefined) return window.mapWebGL2Available;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  try {
    const gl = canvas.getContext('webgl2');
    window.mapWebGL2Available = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    // An inconclusive probe leaves actual startup and recovery to MapLibre.
  }
  return window.mapWebGL2Available !== false;
}

export function streetsUnsupported() {
  return typeof window !== 'undefined' && window.mapWebGL2Available === false;
}

export function shouldPreparePhoneStreets() {
  return isPhoneViewport() && canLoadStreets() && navigator.onLine && !document.hidden && !streetsUnsupported();
}

export function canWarmMap(minMbps = 0) {
  const connection = network();
  return canLoadStreets() && connection?.effectiveType !== '3g' && (connection?.downlink ?? 0) >= minMbps;
}

export function limitMapPhotos() {
  const downlink = network()?.downlink;
  return !canWarmMap() || (downlink !== undefined && downlink > 0 && downlink < 3);
}

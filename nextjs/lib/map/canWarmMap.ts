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
  interface Window {
    mapWebGL2Available?: boolean;
    mapGPUWarmup?: Promise<void>;
  }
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

// Cold GPU initialization can block the main thread. Warm it in parallel,
// but always test the DOM canvas itself. Browsers can allow WebGL in a
// worker while denying it on the page, or vice versa.
function warmGPU(): Promise<void> {
  const script = `const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    postMessage(null);`;
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    let worker: Worker;
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const timer = window.setTimeout(finish, 500);
    function finish() {
      window.clearTimeout(timer);
      worker.terminate();
      resolve();
    }
    worker.onmessage = finish;
    worker.onerror = event => {
      event.preventDefault();
      finish();
    };
  });
}

export async function prepareStreetSupport() {
  if (window.mapWebGL2Available === undefined && typeof OffscreenCanvas !== 'undefined') {
    window.mapGPUWarmup ??= warmGPU().catch(() => {});
    await window.mapGPUWarmup;
    delete window.mapGPUWarmup;
  }
  return checkStreetSupport();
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

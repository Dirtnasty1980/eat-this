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

export function shouldPreparePhoneStreets() {
  return isPhoneViewport() && canLoadStreets() && navigator.onLine && !document.hidden;
}

export function canWarmMap(minMbps = 0) {
  const connection = network();
  return canLoadStreets() && connection?.effectiveType !== '3g' && (connection?.downlink ?? 0) >= minMbps;
}

export function limitMapPhotos() {
  const downlink = network()?.downlink;
  return !canWarmMap() || (downlink !== undefined && downlink > 0 && downlink < 3);
}

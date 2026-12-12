import { mapWorkerUrl } from './mapWorkerUrl';

type StreetLayer = typeof import('./MapCanvasLayer');
let pending: Promise<StreetLayer> | undefined;
export const pendingStreetLayer = () => pending;

let workerDownload: Promise<void> | undefined;

export function loadStreetLayer() {
  if (navigator.onLine) {
    // Use the HTTP cache. A failed link preload could be replayed by the
    // browser when the user explicitly retries after reconnecting.
    workerDownload ??= fetch(mapWorkerUrl())
      .then(async response => {
        if (!response.ok) throw Error('Map worker ' + response.status);
        await response.arrayBuffer();
      })
      .catch(() => { workerDownload = undefined; });
  }
  pending ??= import('./MapCanvasLayer').finally(() => { pending = undefined; });
  return pending;
}

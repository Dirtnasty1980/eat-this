import { afterOpeningPaint } from '../app/components/map/afterOpeningPaint';
import { PHONE_MEDIA, phoneArtwork } from '../lib/map/cityOverview';
import { currentTheme } from '../lib/theme';

// Pins and controls can paint before the map. Give the same image used by
// CSS and Leaflet priority over fonts and hydration on a cold connection.
export function afterOpeningMedia(start: () => void) {
  if (document.documentElement.dataset.activePage !== 'map' ||
      !matchMedia(PHONE_MEDIA).matches || /[?&](r|me)=./.test(location.search)) {
    afterOpeningPaint(start);
    return;
  }
  let painted = false;
  let loaded = false;
  const intent = new AbortController();
  const finish = () => {
    if (intent.signal.aborted) return;
    intent.abort();
    clearTimeout(deadline);
    start();
  };
  // The image load event precedes its paint. Keep font layout and script
  // startup out of that frame while still giving input immediate priority.
  const afterImage = () => requestAnimationFrame(() => requestAnimationFrame(finish));
  const deadline = window.setTimeout(finish, 3000);
  afterOpeningPaint(reason => {
    painted = true;
    if (reason !== 'ready') finish();
    else if (loaded) afterImage();
  });
  for (const type of ['pointerdown', 'keydown', 'focusin', 'wheel']) {
    window.addEventListener(type, finish, { capture: true, passive: true, signal: intent.signal });
  }
  // The head bootstrap restores the palette in the same script.
  queueMicrotask(() => {
    const image = new Image();
    image.fetchPriority = 'high';
    const ready = () => {
      if (loaded) return;
      loaded = true;
      if (painted) afterImage();
    };
    image.onload = image.onerror = ready;
    image.src = phoneArtwork(currentTheme());
    if (image.complete) ready();
  });
}

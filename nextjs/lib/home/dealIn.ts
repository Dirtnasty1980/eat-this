import { appScroller } from '@/lib/dom/appScroller';

/** Die Bezirkskarte kommt beim ersten Scrollen ins Bild. Ist sie beim Laden
 *  bereits sichtbar, bleibt sie sofort an ihrem Platz. */
export function onFirstView(
  section: Element,
  prepare: () => void,
  play: () => void,
): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  let armed = false;
  const root = appScroller();
  const bottomInset = Math.round((root?.clientHeight || window.innerHeight) * 0.2);
  const io = new IntersectionObserver(
    ([entry]) => {
      // Der sichtbare Bereich endet 20% vor dem unteren Fensterrand.
      // Ein Anteil der gesamten Section wäre bei kurzen Viewports unerreichbar.
      const inView = entry.isIntersecting;
      if (!armed) {
        armed = true;
        if (inView) {
          io.disconnect();
          return;
        }
        prepare();
        return;
      }
      if (!inView) return;
      io.disconnect();
      play();
    },
    { root, rootMargin: `0px 0px -${bottomInset}px 0px`, threshold: 0 },
  );
  io.observe(section);
  return () => io.disconnect();
}

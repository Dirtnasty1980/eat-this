// Share one frame per scroll update. Stop listening when the artwork leaves the viewport.
export function whileVisible(
  frame: HTMLElement,
  update: () => void,
  onExit?: (entry: IntersectionObserverEntry) => void,
) {
  let raf = 0;
  const paint = () => {
    raf = 0;
    update();
  };
  const scroll = () => { if (!raf) raf = requestAnimationFrame(paint); };
  const stop = () => {
    window.removeEventListener('scroll', scroll, true);
    window.removeEventListener('resize', scroll);
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) {
      stop();
      onExit?.(entry);
      return;
    }
    scroll();
    window.addEventListener('scroll', scroll, { capture: true, passive: true });
    window.addEventListener('resize', scroll);
  });
  observer.observe(frame);
  return () => {
    stop();
    observer.disconnect();
  };
}

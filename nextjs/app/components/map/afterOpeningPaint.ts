/**
 * Give the geographic links and the first visible list row a frame before
 * constructing overlays or warming nearby details. Input starts work immediately.
 */
export function afterOpeningPaint(start: (reason: 'ready' | 'input' | 'timeout') => void): () => void {
  if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes('paint') ||
      performance.getEntriesByName('first-contentful-paint').length) {
    start('ready');
    return () => {};
  }

  const intent = new AbortController();
  const observer = new PerformanceObserver(entries => {
    if (entries.getEntriesByName('first-contentful-paint').length) run('ready');
  });
  // Some embedded browsers expose paint timing without reporting an entry.
  const deadline = window.setTimeout(() => run('timeout'), 2000);
  function cancel() {
    window.clearTimeout(deadline);
    observer.disconnect();
    intent.abort();
  }
  function run(reason: 'ready' | 'input' | 'timeout') {
    if (intent.signal.aborted) return;
    cancel();
    start(reason);
  }
  observer.observe({ type: 'paint', buffered: true });
  for (const event of ['pointerdown', 'keydown', 'focusin', 'wheel']) {
    window.addEventListener(event, () => run('input'), { capture: true, passive: true, signal: intent.signal });
  }
  return cancel;
}

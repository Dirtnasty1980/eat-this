import { useCallback, useEffect, useRef, useState } from 'react';

/** Next keeps its stylesheet elements after a failed request. Reuse their
 * position in the cascade when the visitor retries the map or the sheet. */
export function useMapStylesheetRetry(active: boolean) {
  const failed = useRef(new Set<HTMLLinkElement>());
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!active) return;
    function observe(event: Event) {
      const link = event.target;
      if (!(link instanceof HTMLLinkElement) || link.rel !== 'stylesheet') return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || !url.pathname.startsWith('/_next/static/css/')) return;
      if (event.type === 'error') failed.current.add(link);
      else if (!failed.current.delete(link)) return;
      setUnavailable(failed.current.size > 0);
    }
    document.addEventListener('error', observe, true);
    document.addEventListener('load', observe, true);
    return () => {
      document.removeEventListener('error', observe, true);
      document.removeEventListener('load', observe, true);
    };
  }, [active]);

  const retry = useCallback(() => {
    for (const link of failed.current) {
      // WebKit can expose an empty sheet after an error. Only load confirms success.
      if (!link.isConnected) {
        failed.current.delete(link);
        continue;
      }
      const url = new URL(link.href);
      url.searchParams.set('map-retry', String(Date.now()));
      link.href = url.href;
    }
    setUnavailable(failed.current.size > 0);
  }, []);

  return { unavailable, retry };
}

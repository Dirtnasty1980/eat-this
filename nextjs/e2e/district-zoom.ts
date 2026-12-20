import type { Locator } from '@playwright/test';

/** Observe the selected outline before the route change removes the map. */
export function observeDistrictZoom(region: Locator) {
  return region.evaluate(path => {
    const map = (path as SVGPathElement).ownerSVGElement!;
    const observer = new MutationObserver(() => {
      const snapshot = document.querySelector<SVGSVGElement>('body > svg[style*="district-opening"]');
      if (snapshot && snapshot.querySelector('path')?.getAttribute('d') === path.getAttribute('d')) {
        const box = snapshot.getBoundingClientRect();
        if (box.bottom > 0 && box.top < innerHeight) document.documentElement.dataset.zoom = 'shared';
      }
      if (map.viewBox.baseVal.width < 640) document.documentElement.dataset.zoom = 'fallback';
    });
    observer.observe(document.body, { childList: true });
    observer.observe(map, { attributes: true, attributeFilter: ['viewBox'] });
    return typeof document.startViewTransition === 'function';
  });
}

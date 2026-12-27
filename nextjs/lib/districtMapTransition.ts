import type { MouseEvent } from 'react';

let finishNavigation: (() => void) | undefined;

/** Hold the new snapshot until the destination map has mounted. */
export function transitionToDistrictMap(navigate: () => void) {
  if (!document.startViewTransition) { navigate(); return; }
  document.startViewTransition(() => new Promise<void>(resolve => {
    const timeout = window.setTimeout(done, 3000);
    function done() {
      window.clearTimeout(timeout);
      finishNavigation = undefined;
      resolve();
    }
    finishNavigation = done;
    navigate();
  }));
}

export function districtMapReady() { finishNavigation?.(); }

/** Carry the selected shape to its actual position in the district header.
 *  `fill` is the colour the shape has at the moment of the click. */
export function transitionToDistrict(
  path: SVGPathElement, slug: string, navigate: () => void, fill: string,
) {
  const screen = path.getBoundingClientRect();
  const bounds = path.getBBox();
  const pad = Math.max(bounds.width, bounds.height) * .08;
  const scale = screen.width / bounds.width;
  const snapshot = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  snapshot.setAttribute('viewBox', `${bounds.x - pad} ${bounds.y - pad} ${bounds.width + pad * 2} ${bounds.height + pad * 2}`);
  snapshot.setAttribute('aria-hidden', 'true');
  Object.assign(snapshot.style, {
    position: 'fixed', left: `${screen.left - pad * scale}px`, top: `${screen.top - pad * scale}px`,
    width: `${(bounds.width + pad * 2) * scale}px`, height: `${(bounds.height + pad * 2) * scale}px`,
    pointerEvents: 'none', zIndex: '1000', viewTransitionName: 'district-opening',
    fill, stroke: 'var(--et-white)', strokeWidth: '1.5',
  });
  snapshot.append(path.cloneNode(true));
  document.body.append(snapshot);
  const oldVisibility = path.style.visibility;
  path.style.visibility = 'hidden';
  document.documentElement.dataset.districtEntering = '';
  const transition = document.startViewTransition(() => new Promise<void>(resolve => {
    const observer = new MutationObserver(check);
    function done() {
      clearTimeout(timeout);
      observer.disconnect();
      snapshot.remove();
      path.style.visibility = oldVisibility;
      resolve();
    }
    function check() {
      if (document.querySelector(`[data-district-outline="${CSS.escape(slug)}"]`)) done();
    }
    observer.observe(document.body, { childList: true, subtree: true });
    const timeout = setTimeout(done, 3000);
    navigate();
    check();
  }));
  void transition.finished.catch(() => {}).finally(() => {
    snapshot.remove();
    path.style.visibility = oldVisibility;
    delete document.documentElement.dataset.districtEntering;
  });
}

/** Let the link navigate normally. Move the actual heading from the list
 *  label's position and type size, keeping the letters sharp as they grow. */
export function transitionToDistrictName(event: MouseEvent<HTMLAnchorElement>, slug: string) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
    event.shiftKey || event.altKey || typeof Element.prototype.animate !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const link = event.currentTarget;
  const name = link.querySelector<HTMLElement>('[data-district-name]') ?? link;
  const start = name.getBoundingClientRect();
  const style = getComputedStyle(name);
  const size = parseFloat(style.fontSize);
  const color = style.color;
  const tracking = (parseFloat(style.letterSpacing) || 0) / size;
  const selector = `[data-district-header="${CSS.escape(slug)}"] #district-title`;
  const observer = new MutationObserver(() => {
    const title = document.querySelector<HTMLElement>(selector);
    if (!title) return;
    observer.disconnect();
    clearTimeout(timeout);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const end = title.getBoundingClientRect();
    const scale = size / parseFloat(getComputedStyle(title).fontSize);
    const x = start.left - end.left;
    const y = start.top - end.top;
    title.animate([
      { transform: `translate(${x}px, ${y}px) scale(${scale})`, transformOrigin: 'top left',
        color, letterSpacing: `${tracking}em` },
      { transform: 'none', transformOrigin: 'top left', color: getComputedStyle(title).color,
        letterSpacing: getComputedStyle(title).letterSpacing },
    ], { id: 'district-name', duration: 540, easing: 'cubic-bezier(.25, .75, .25, 1)' });

    // Fade in the surrounding header as the name clears the intro.
    const heading = title.parentElement!;
    for (const part of [title, heading]) {
      for (const sibling of Array.from(part.parentElement!.children)) {
        if (sibling === part) continue;
        sibling.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 480,
          easing: part === title ? 'cubic-bezier(.65, 0, .7, 0)' : 'ease-in-out',
        });
      }
    }
  });
  const timeout = window.setTimeout(() => observer.disconnect(), 2000);
  observer.observe(document.body, { childList: true, subtree: true });
}

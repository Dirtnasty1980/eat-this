import { afterOpeningMedia } from './afterOpeningMedia';
import { afterOpeningPaint } from '../app/components/map/afterOpeningPaint';
import { closeBurgerDrawer, onDrawerKeyDown, openBurgerDrawer } from '../app/components/burgerDrawerState';

const root = document.documentElement;
const page = root.dataset.activePage;
if (page === 'start' || page === 'kategorie') {
  // A fast load event can precede paint. Keep the below-fold paper out of
  // both the first frame and the critical resource queue.
  root.setAttribute('data-paper-later', '');
  const showPaper = () => {
    root.removeAttribute('data-paper-later');
    document.removeEventListener('scroll', showPaper, true);
  };
  document.addEventListener('scroll', showPaper, { capture: true, passive: true });
  window.addEventListener('load', () => afterOpeningPaint(showPaper), { once: true });
}

// Paint the mobile opening with the system fallback. Input releases the brand fonts immediately.
if (matchMedia('(max-width: 767px)').matches && !location.hash &&
    (page === 'start' || page === 'map' || page === 'news' || page === 'restaurant' ||
      (page === 'kategorie' && location.pathname.includes('/kategorie/')))) {
  root.setAttribute('data-opening', '');
  afterOpeningMedia(() => root.removeAttribute('data-opening'));

  // Paper textures are decorative. Load them when the phone has bandwidth
  // again, immediately on input, or at the deadline if a transfer stalls.
  root.setAttribute('data-plain-paper', '');
  const intent = new AbortController();
  const restore = () => {
    root.removeAttribute('data-plain-paper');
    intent.abort();
    clearTimeout(deadline);
  };
  const deadline = window.setTimeout(restore, 3000);
  for (const event of ['pointerdown', 'keydown', 'scroll', 'load']) {
    window.addEventListener(event, restore, { capture: event !== 'load', passive: true, signal: intent.signal });
  }

  // The phone browser starts lazy images several screens ahead. Only defer
  // groups with fixed photo frames. Scrolling or approaching any member
  // releases its group without waiting for React or the application scripts.
  if ('IntersectionObserver' in window) {
    const groups = page === 'start'
      ? [['data-later-deck', '[data-hub-musteats]']]
      : page === 'kategorie' || page === 'restaurant'
        ? [
            ['data-later-photos', '[data-issue-spots="featured"] article + article [data-spot-photo], #kategorien [data-spot-photo]'],
            ['data-later-backs', '[data-spot-backs]'],
          ]
        : [];
    for (const [attribute, selector] of groups) {
      root.setAttribute(attribute, '');
      const release = () => {
        root.removeAttribute(attribute);
        observer.disconnect();
        document.removeEventListener('scroll', release, true);
      };
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) release();
      }, { rootMargin: '48px' });
      document.addEventListener('scroll', release, { capture: true, passive: true });
      document.addEventListener('DOMContentLoaded', () => {
        if (!root.hasAttribute(attribute)) return;
        const frames = document.querySelectorAll(selector);
        if (!frames.length) release();
        else frames.forEach(frame => observer.observe(frame));
      }, { once: true });
      window.addEventListener('load', release, { once: true });
    }
  }
}

let pendingAction: HTMLButtonElement | undefined;

function onClick(event: MouseEvent) {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button');
  if (!button) return;
  if (button.getAttribute('aria-controls') === 'burgerDrawer') {
    // Capture also reaches a hydrating boundary that stops propagation.
    // Wait until the target has had a chance to cancel the click.
    requestAnimationFrame(() => {
      if (!event.defaultPrevented && button.isConnected) openBurgerDrawer(button);
    });
    return;
  }
  if (!button.closest('#burgerDrawer')) return;
  if (button.id === 'burgerClose' || button.id === 'burgerBackdrop') {
    pendingAction = undefined;
    closeBurgerDrawer();
    return;
  }
  // Links work natively. React owns theme, language, Remy and account actions.
  event.stopPropagation();
  pendingAction = button;
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') pendingAction = undefined;
  onDrawerKeyDown(event);
}

document.addEventListener('click', onClick, true);
document.addEventListener('keydown', onKeyDown);
window.finishEarlyMenu = () => {
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('keydown', onKeyDown);
  delete window.finishEarlyMenu;
  if (pendingAction?.isConnected && pendingAction.closest('#burgerDrawer.active')) {
    pendingAction.click();
  }
};

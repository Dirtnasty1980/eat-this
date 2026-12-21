declare global {
  interface Window {
    finishEarlyMenu?: () => void;
  }
}

const BURGER_CANVAS_COLOR = '#ffffff';

// The DOM survives hydration, including the element that should regain focus.
type Drawer = HTMLElement & { returnFocus?: HTMLElement };

function getDrawer() {
  return document.getElementById('burgerDrawer') as Drawer | null;
}

function tintMobileCanvasForDrawer() {
  if (!window.matchMedia('(max-width: 1023.98px)').matches) return;

  document.documentElement.dataset.burgerPrevBg = document.documentElement.style.backgroundColor;
  document.body.dataset.burgerPrevBg = document.body.style.backgroundColor;
  document.documentElement.style.backgroundColor = BURGER_CANVAS_COLOR;
  document.body.style.backgroundColor = BURGER_CANVAS_COLOR;
}

function restoreMobileCanvasTint() {
  if ('burgerPrevBg' in document.documentElement.dataset) {
    document.documentElement.style.backgroundColor =
      document.documentElement.dataset.burgerPrevBg || '';
    delete document.documentElement.dataset.burgerPrevBg;
  }
  if ('burgerPrevBg' in document.body.dataset) {
    document.body.style.backgroundColor = document.body.dataset.burgerPrevBg || '';
    delete document.body.dataset.burgerPrevBg;
  }
}

function lockBody() {
  if (document.body.dataset.burgerLockMode) return;

  tintMobileCanvasForDrawer();

  if (window.innerWidth < 768) {
    document.body.dataset.burgerLockMode = 'fixed';
    document.body.dataset.burgerLockY = String(window.scrollY);
    document.body.style.position = 'fixed';
    document.body.style.top = `-${window.scrollY}px`;
    document.body.style.width = '100%';
    return;
  }

  document.body.dataset.burgerLockMode = 'overflow';
  document.body.dataset.burgerPrevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
}

function unlockBody(restoreScroll: boolean) {
  const lockMode = document.body.dataset.burgerLockMode;
  if (lockMode === 'fixed') {
    const storedY = parseInt(document.body.dataset.burgerLockY || '0', 10) || 0;
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    /* Same task as lifting the lock, and `instant`: html carries
       scroll-behavior: smooth, so a two-argument scrollTo would be an animation
       from the top back down — one rAF later, after a painted frame at y=0. On
       the phone map that reads as the page jumping away and gliding back. */
    if (restoreScroll) window.scrollTo({ top: storedY, behavior: 'instant' });
  } else if (lockMode === 'overflow') {
    document.body.style.overflow = document.body.dataset.burgerPrevOverflow || '';
  }

  delete document.body.dataset.burgerLockMode;
  delete document.body.dataset.burgerLockY;
  delete document.body.dataset.burgerPrevOverflow;
  restoreMobileCanvasTint();
}

function setTriggersExpanded(expanded: boolean) {
  document.querySelectorAll('button[aria-controls="burgerDrawer"]').forEach((button) => {
    button.setAttribute('aria-expanded', String(expanded));
  });
}

export function openBurgerDrawer(trigger?: HTMLElement) {
  const drawer = getDrawer();
  if (!drawer || drawer.classList.contains('active')) return;

  drawer.returnFocus = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : undefined);
  drawer.hidden = false;
  drawer.removeAttribute('inert');
  drawer.removeAttribute('aria-hidden');
  setTriggersExpanded(true);
  // Record the off-canvas panel state after leaving display:none so adding
  // .active below still animates the opening transform.
  void drawer.offsetWidth;
  // Bewegung sofort: Das Menü startet im Klick-Frame, jede Verzögerung fühlt
  // sich zäh an. Teuer ist in diesem Frame nicht die Animation, sondern
  // lockBody(): `position: fixed` auf den Body ist ein Reflow der ganzen Seite,
  // dazu der Canvas-Tint. Das läuft deshalb einen Frame später; da läuft das
  // Blatt schon im Compositor und merkt davon nichts. Ein Frame ohne
  // Scroll-Sperre ist unkritisch: Die Sperre hält die sichtbare Position
  // ohnehin identisch (top: -scrollY).
  drawer.classList.add('active');
  window.requestAnimationFrame(() => {
    if (!drawer.isConnected || !drawer.classList.contains('active')) return;
    lockBody();
    document.getElementById('burgerClose')?.focus({ preventScroll: true });
  });
}

export function closeBurgerDrawer(restoreScroll = true) {
  const drawer = getDrawer();
  if (!drawer?.classList.contains('active')) return;

  drawer.classList.remove('active');
  drawer.setAttribute('aria-hidden', 'true');
  drawer.setAttribute('inert', '');
  setTriggersExpanded(false);
  // iOS Safari can keep sampling an opacity-hidden fixed layer behind its URL
  // and status bars. Remove the full-screen sheet from rendering before
  // restoring the page canvas and scroll position.
  drawer.hidden = true;
  void drawer.offsetWidth;
  unlockBody(restoreScroll);
  const restoreTarget = drawer.returnFocus;
  delete drawer.returnFocus;
  if (restoreScroll) {
    window.requestAnimationFrame(() => restoreTarget?.focus({ preventScroll: true }));
  }
}

export function onDrawerKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeBurgerDrawer();
    return;
  }
  if (event.key !== 'Tab') return;
  const drawer = getDrawer();
  if (!drawer?.classList.contains('active')) return;
  const focusable = Array.from(
    drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled]):not([tabindex="-1"])')
  ).filter((element) => element.offsetParent !== null);
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

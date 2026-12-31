// Inputs also match :focus-visible after a tap. Remember how this focus
// started, including a tap on the label before React takes over.
export function watchSearchFocus(form: HTMLFormElement, signal: AbortSignal) {
  form.addEventListener('pointerdown', () => { form.dataset.pointerFocus = ''; }, { signal });
  form.addEventListener('focusout', () => { delete form.dataset.pointerFocus; }, { signal });
  form.addEventListener('keydown', event => {
    if (event.key === 'Tab' || event.key.startsWith('Arrow') || event.key === 'Escape') {
      delete form.dataset.pointerFocus;
    }
  }, { signal });
}

// Move the grip relative to its actual position, even halfway through the
// list. The document and its scroll position stay in place behind the map.
export function watchDraftPanel(panel: HTMLElement, onDismiss?: () => void) {
  const body = panel.closest<HTMLElement>('[data-map-body]');
  const grip = body?.querySelector<HTMLElement>('[data-map-sheet][data-view="list"] [data-sheet-handle]');
  const sheet = grip?.closest<HTMLElement>('[data-map-sheet]');
  const viewport = window.visualViewport;
  // Keep the grip under the finger through click. Restoring on pointerdown
  // would send the synthesized touch click to the restaurant underneath.
  const hold = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const dismiss = (event: MouseEvent) => {
    hold(event);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onDismiss?.();
  };
  grip?.addEventListener('pointerdown', hold, true);
  grip?.addEventListener('mousedown', hold, true);
  grip?.addEventListener('click', dismiss, true);
  const measure = () => {
    const height = viewport?.height ?? window.innerHeight;
    panel.style.setProperty('--map-search-room', height + 'px');
    if (!body || !grip || !sheet) return;
    // The sticky header can move on resize or when iOS scrolls the caret.
    const [, dy] = getComputedStyle(sheet).translate.split(' ');
    const origin = grip.getBoundingClientRect().top - (parseFloat(dy) || 0);
    body.style.setProperty('--grip-origin', origin + 'px');
    body.style.setProperty('--draft-bottom', height + (viewport?.offsetTop ?? 0) + 'px');
  };
  measure();
  viewport?.addEventListener('resize', measure);
  viewport?.addEventListener('scroll', measure);
  window.addEventListener('resize', measure);
  window.addEventListener('scroll', measure, { passive: true });
  return () => {
    viewport?.removeEventListener('resize', measure);
    viewport?.removeEventListener('scroll', measure);
    window.removeEventListener('resize', measure);
    window.removeEventListener('scroll', measure);
    grip?.removeEventListener('pointerdown', hold, true);
    grip?.removeEventListener('mousedown', hold, true);
    grip?.removeEventListener('click', dismiss, true);
    body?.style.removeProperty('--draft-bottom');
    body?.style.removeProperty('--grip-origin');
  };
}

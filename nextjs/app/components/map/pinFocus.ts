type PinKeyEvent = Pick<KeyboardEvent, 'key' | 'stopPropagation' | 'preventDefault'>;

function centre(pin: HTMLElement) {
  // The logo can lean sideways to separate two closely spaced pins.
  const box = (pin.querySelector('img') ?? pin).getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

export function movePinFocus(button: HTMLElement, event: PinKeyEvent) {
  const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  if (!horizontal && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  event.stopPropagation();
  const surface = button.closest('[data-overview-map], .maplibregl-map, [data-map-canvas]');
  if (!surface) return;
  const start = centre(button);
  const sign = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
  const candidates = [];
  for (const pin of surface.querySelectorAll<HTMLElement>('[data-spot-pin]')) {
    if (pin === button) continue;
    const { x, y } = centre(pin);
    const dx = x - start.x, dy = y - start.y;
    const forward = sign * (horizontal ? dx : dy);
    if (forward < 1) continue;
    // Prefer a neighbour in line with the arrow over a sideways detour.
    const score = forward ** 2 + 4 * (horizontal ? dy : dx) ** 2;
    candidates.push({ pin, x, y, score });
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const { pin, x, y } of candidates) {
    if (document.elementFromPoint(x, y)?.closest('[data-spot-pin]') !== pin) continue;
    button.tabIndex = -1;
    pin.tabIndex = 0;
    pin.focus({ preventScroll: true });
    break;
  }
}

export function updatePinTabStop(surface: HTMLElement) {
  const pins = Array.from(surface.querySelectorAll<HTMLElement>('[data-spot-pin]'));
  const visible = (pin: HTMLElement) => {
    const { x, y } = centre(pin);
    const hit = document.elementFromPoint(x, y);
    return hit?.closest('[data-spot-pin]') === pin;
  };
  const focused = pins.find(pin => pin === document.activeElement && visible(pin));
  const first = focused ?? pins.find(visible);
  for (const pin of pins) {
    const next = pin === first ? 0 : -1;
    if (pin.tabIndex !== next) pin.tabIndex = next;
  }
}

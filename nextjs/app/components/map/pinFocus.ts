type PinKeyEvent = Pick<KeyboardEvent, 'key' | 'stopPropagation' | 'preventDefault'>;

export function movePinFocus(button: HTMLElement, event: PinKeyEvent) {
  const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 0;
  if (!step) return;
  event.preventDefault();
  event.stopPropagation();
  const surface = button.closest('[data-overview-map], .maplibregl-map, [data-map-canvas]');
  const pins = Array.from(surface?.querySelectorAll<HTMLElement>('[data-spot-pin]') ?? []);
  const start = pins.indexOf(button);
  for (let distance = 1; distance <= pins.length; distance++) {
    const next = pins[(start + distance * step + pins.length) % pins.length];
    const box = next.getBoundingClientRect();
    const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
    if (!hit || !surface?.contains(hit)) continue;
    button.tabIndex = -1;
    next.tabIndex = 0;
    next.focus({ preventScroll: true });
    break;
  }
}

export function updatePinTabStop(surface: HTMLElement) {
  const pins = Array.from(surface.querySelectorAll<HTMLElement>('[data-spot-pin]'));
  const visible = (pin: HTMLElement) => {
    const box = pin.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit?.closest('[data-spot-pin]') === pin;
  };
  const focused = pins.find(pin => pin === document.activeElement && visible(pin));
  const first = focused ?? pins.find(visible);
  for (const pin of pins) {
    const next = pin === first ? 0 : -1;
    if (pin.tabIndex !== next) pin.tabIndex = next;
  }
}

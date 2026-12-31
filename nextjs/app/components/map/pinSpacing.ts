// Only shrink the artwork at city zoom. The button and the selected pin
// keep their own dimensions in both renderers.
export function pinSizes(zoom: number) {
  const street = Math.min(1, Math.max(0, (zoom - 13) / 2));
  const art = zoom < 13 ? Math.max(0.42, 0.46 + (zoom - 12) * 0.13) : 0.59 + 0.27 * street;
  return { scale: (0.79 + 0.21 * street).toFixed(2), art: art.toFixed(2) };
}

type Point = { x: number; y: number; fixed?: boolean };

// Keep each button anchored to its coordinate. Only the artwork can lean
// left or right, and only if this removes more overlap than it creates.
export function pinSides(points: Point[], gap: number, step: number) {
  const sorted = points.map((point, index) => ({ ...point, index }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const sides = points.map(() => 0);
  const reach = gap + 2 * step;
  let start = 0;
  for (const point of sorted) {
    if (point.fixed) continue;
    while (sorted[start].x < point.x - reach) start++;
    let centre = 0, left = 0, right = 0;
    for (let j = start; j < sorted.length; j++) {
      const other = sorted[j];
      if (other.x > point.x + reach) break;
      const dy = Math.abs(other.y - point.y);
      if (other === point || dy >= gap) continue;
      const dx = other.x + sides[other.index] * step - point.x;
      const penalty = (x: number) => Math.max(0, gap - Math.abs(x)) * (gap - dy);
      centre += penalty(dx);
      left += penalty(dx + step);
      right += penalty(dx - step);
    }
    if (centre - Math.min(left, right) > gap * 2) sides[point.index] = left <= right ? -1 : 1;
  }
  return sides;
}

export function spacePins(pins: { button: HTMLElement; x: number; y: number }[], zoom: number) {
  const scale = Math.min(1, Math.max(0, (zoom - 12) / 3));
  const sides = pinSides(pins.map(({ button, x, y }) => ({
    x, y, fixed: button.getAttribute('aria-pressed') === 'true',
  })), 18 + scale * 16, 10 + scale * 3);
  pins.forEach(({ button }, index) => {
    const side = sides[index] < 0 ? 'left' : sides[index] > 0 ? 'right' : undefined;
    if (side === button.dataset.pinSide) return;
    if (side) button.dataset.pinSide = side;
    else delete button.dataset.pinSide;
  });
}

// Measure the painted logos, including their sideways offset. A touch on
// artwork beats a transparent margin. Only near ties warrant another zoom.
export function nearestPins(hits: { id: string; rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'> }[], x: number, y: number) {
  const ranked = hits.map(({ id, rect }) => {
    const dx = Math.abs(x - rect.left - rect.width / 2);
    const dy = Math.abs(y - rect.top - rect.height / 2);
    return { id, inside: dx <= rect.width / 2 && dy <= rect.height / 2, distance: Math.hypot(dx, dy) };
  }).sort((a, b) => Number(b.inside) - Number(a.inside) || a.distance - b.distance);
  const first = ranked[0];
  return ranked.filter(hit => hit.inside === first.inside && hit.distance - first.distance <= 1.5)
    .map(hit => hit.id);
}

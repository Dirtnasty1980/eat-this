import { useEffect, useRef, type RefObject } from 'react';
import type { ListSurface } from '@/lib/map/listCenter';
import type { MapRestaurant } from '@/lib/types';

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
type Surface = ListSurface & {
  panBy(offset: [number, number], options: { duration: number }, data: { previewPan: true }): unknown;
};

// The unobstructed space is the union of four rectangles around the preview.
// Clamp into each one and choose the smallest possible camera movement.
export function previewOffset(pin: Box, view: Box, card: Box): [number, number] | null {
  let best: [number, number] | null = null;
  let distance = Infinity;
  for (const rect of [
    { ...view, top: Math.max(view.top, card.bottom + 8) },
    { ...view, right: Math.min(view.right, card.left - 8) },
    { ...view, left: Math.max(view.left, card.right + 8) },
    { ...view, bottom: Math.min(view.bottom, card.top - 8) },
  ]) {
    if (rect.right - rect.left < pin.right - pin.left || rect.bottom - rect.top < pin.bottom - pin.top) continue;
    const dx = Math.min(pin.left - rect.left, Math.max(0, pin.right - rect.right));
    const dy = Math.min(pin.top - rect.top, Math.max(0, pin.bottom - rect.bottom));
    const length = Math.hypot(dx, dy);
    if (length < distance) {
      best = [Math.round(dx), Math.round(dy)];
      distance = length;
    }
  }
  return best;
}

export function usePreviewPan(spot: MapRestaurant | undefined, surface: RefObject<Surface | null>,
  ready: boolean, detailOpen: boolean, panelHidden?: boolean) {
  const placement = useRef<{ id: string; width: number; height: number; card: Box } | null>(null);
  const wasDetail = useRef(false);
  useEffect(() => {
    const restored = wasDetail.current ? placement.current : null;
    wasDetail.current = detailOpen;
    if (detailOpen) return;
    if (!spot) placement.current = null;
    const map = surface.current;
    if (!ready || !map || !spot) return;
    const host = map.getContainer();
    const root = host.closest('[data-map-body]');
    const preview = root?.querySelector('[data-spot-preview]');
    if (!root || !preview) return;
    const sheet = !panelHidden && root.querySelector('[data-map-sheet]');
    const avatar = host.querySelector('.user-loc-marker');
    let frame = 0;
    const check = (retry: boolean) => {
      if (!host.isConnected || surface.current !== map) return;
      const box = host.getBoundingClientRect();
      const card = preview.getBoundingClientRect();
      const panel = sheet && sheet.getBoundingClientRect();
      const view = {
        left: Math.max(0, box.left) + 8,
        top: Math.max(0, box.top, (root.querySelector('[data-map-burger]')?.getBoundingClientRect().bottom ?? 0)) + 6,
        right: Math.min(innerWidth, box.right) - 8,
        bottom: Math.min(innerHeight, box.bottom) - 8,
      };
      if (panel && panel.left > view.left && panel.top <= view.top) view.right = Math.min(view.right, panel.left - 8);
      else if (panel) view.bottom = Math.min(view.bottom, panel.top - 8);
      const button = host.querySelector(`[data-spot-pin="${CSS.escape(spot._id)}"]`);
      const art = button?.querySelector('img')?.getBoundingClientRect();
      // A distant list neighbour gets a DOM marker only after it enters the map.
      const pin = art?.width ? art : (() => {
        const point = map.project([spot.lng, spot.lat]);
        const x = box.left + point.x, y = box.top + point.y;
        return { left: x - 18, top: y - 40, right: x + 18, bottom: y + 6 };
      })();
      // Keep the marker at its exact position while a nearby preview is open.
      const user = avatar?.getBoundingClientRect();
      if (user) avatar?.toggleAttribute('data-preview-overlap',
        user.left < pin.right && user.right > pin.left && user.top < pin.bottom && user.bottom > pin.top);
      // A restored camera already includes the preview pan. The logo still
      // has its larger detail dimensions while the street layer repaints.
      if (restored?.id === spot._id && restored.width === innerWidth && restored.height === innerHeight &&
          restored.card.left === card.left && restored.card.right === card.right &&
          restored.card.top === card.top && restored.card.bottom === card.bottom) return;
      const offset = previewOffset(pin, view, card);
      if (!offset) return;
      placement.current = { id: spot._id, width: innerWidth, height: innerHeight, card };
      if (!offset[0] && !offset[1]) return;
      map.panBy(offset, { duration: 0 }, { previewPan: true });
      if (retry) frame = requestAnimationFrame(() => check(false));
    };
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => check(true));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    observer.observe(host);
    measure();
    return () => {
      avatar?.removeAttribute('data-preview-overlap');
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [spot, surface, ready, detailOpen, panelHidden]);
}

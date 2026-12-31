'use client';
import { useEffect, useRef } from 'react';

// Highlight mounted pins only. Previewing a row must never select a spot,
// start a camera flight or load the street renderer.
export function useListPreview(enabled: boolean, filterKey: string, pinId?: string) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = body.current;
    if (!root || (!enabled && !pinId)) return;
    const sheet = root.querySelector<HTMLElement>('[data-map-sheet]');
    const map = root.querySelector<HTMLElement>('[data-live-map-layer]');
    const content = sheet?.querySelector<HTMLElement>('[data-sheet-content]');
    const header = sheet?.querySelector<HTMLElement>('[data-sheet-grab-zone]');
    if (!map) return;
    if (pinId) {
      const selector = `[data-spot-pin="${CSS.escape(pinId)}"]`;
      const highlight = () => map.querySelectorAll(selector).forEach(pin => pin.setAttribute('data-list-preview', ''));
      const observer = new MutationObserver(highlight);
      observer.observe(map, { childList: true, subtree: true });
      highlight();
      return () => {
        observer.disconnect();
        map.querySelectorAll(selector).forEach(pin => pin.removeAttribute('data-list-preview'));
      };
    }
    if (!sheet || !content || !header) return;

    let row: HTMLElement | null = null;
    let pins: HTMLElement[] = [];
    let frame = 0;
    const findRow = (target: EventTarget | null) => target instanceof Element
      ? target.closest<HTMLElement>('[data-list-row]:not([data-recommendation])') : null;
    const paint = () => {
      for (const pin of pins) pin.removeAttribute('data-list-preview');
      const id = row?.dataset.listRow;
      pins = id ? Array.from(map.querySelectorAll<HTMLElement>(`[data-spot-pin="${CSS.escape(id)}"]`)) : [];
      for (const pin of pins) pin.setAttribute('data-list-preview', '');
    };
    // A renderer handover replaces the pins without moving the list.
    const observer = new MutationObserver(paint);
    const show = (next: HTMLElement | null) => {
      if (row === next) return;
      observer.disconnect();
      row = next;
      paint();
      if (row) observer.observe(map, { childList: true, subtree: true });
    };
    const intent = (event: Event) => {
      if (event instanceof PointerEvent && event.pointerType === 'touch') return;
      show(findRow(event.target));
    };
    const leave = (event?: Event) => {
      if (event instanceof PointerEvent && event.pointerType === 'touch') return;
      show(null);
    };
    const scroll = () => {
      // On desktop the pointer or keyboard chooses the row, including when
      // tabbing scrolls a new restaurant into view at the bottom of the rail.
      if (window.matchMedia('(min-width: 1024px)').matches) return;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = header.getBoundingClientRect();
        // Ignore the last sliver of a card disappearing under the filters.
        const y = Math.max(0, rect.bottom) + 72;
        show(y < window.innerHeight ? findRow(document.elementFromPoint(rect.left + rect.width / 2, y)) : null);
      });
    };
    content.addEventListener('pointerover', intent);
    content.addEventListener('pointerleave', leave);
    content.addEventListener('focusin', intent);
    content.addEventListener('focusout', leave);
    content.addEventListener('scroll', scroll);
    sheet.addEventListener('scroll', scroll);
    window.addEventListener('scroll', scroll);
    return () => {
      cancelAnimationFrame(frame);
      leave();
      content.removeEventListener('pointerover', intent);
      content.removeEventListener('pointerleave', leave);
      content.removeEventListener('focusin', intent);
      content.removeEventListener('focusout', leave);
      content.removeEventListener('scroll', scroll);
      sheet.removeEventListener('scroll', scroll);
      window.removeEventListener('scroll', scroll);
    };
  }, [enabled, filterKey, pinId]);
  return body;
}

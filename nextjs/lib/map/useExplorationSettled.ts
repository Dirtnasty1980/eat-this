'use client';
import { useEffect, useState } from 'react';

export const EXPLORATION_SETTLE_MS = 2300;

/** One quiet period covers the whole invitation. A held pointer, a second
 * gesture or inertial scrolling postpones it. A tap alone never starts it. */
export function useExplorationSettled(enabled: boolean): boolean {
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (!enabled || settled) return;
    let timer: number | undefined;
    let explored = false;
    let touching = false;
    const pointers = new Set<number>();
    const schedule = () => {
      window.clearTimeout(timer);
      if (explored && !touching && !pointers.size && !document.hidden) {
        timer = window.setTimeout(() => setSettled(true), EXPLORATION_SETTLE_MS);
      }
    };
    const gesture = (event: Event) => {
      if (event.type === 'pointermove' && !(event as PointerEvent).buttons) return;
      explored = true;
      schedule();
    };
    const pointer = (event: PointerEvent) => {
      if (event.type === 'pointerdown') pointers.add(event.pointerId);
      else pointers.delete(event.pointerId);
      schedule();
    };
    // Native list scrolling can cancel pointer events before touchend.
    const touch = (event: TouchEvent) => {
      touching = event.touches.length > 0;
      schedule();
    };
    const reset = () => {
      pointers.clear();
      touching = explored = false;
      window.clearTimeout(timer);
    };
    const controller = new AbortController();
    const options = { passive: true, capture: true, signal: controller.signal };
    window.addEventListener('wheel', gesture, options);
    window.addEventListener('touchmove', gesture, options);
    window.addEventListener('pointermove', gesture, options);
    window.addEventListener('pointerdown', pointer, options);
    window.addEventListener('pointerup', pointer, options);
    window.addEventListener('pointercancel', pointer, options);
    window.addEventListener('touchstart', touch, options);
    window.addEventListener('touchend', touch, options);
    window.addEventListener('touchcancel', touch, options);
    window.addEventListener('scroll', schedule, options);
    window.addEventListener('blur', reset, options);
    document.addEventListener('visibilitychange', reset, options);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [enabled, settled]);

  return settled;
}

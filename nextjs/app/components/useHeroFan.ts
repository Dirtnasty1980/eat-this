import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

// Ein Schritt entspricht einer Karte. Über die Naht hinweg ist die letzte
// Karte die linke Nachbarin der ersten.
function distance(steps: number, count: number) {
  return steps - count * Math.round(steps / count);
}

// Die beiden vorderen Karten gehen im Bogen aneinander vorbei. Die äußeren
// verschwinden kleiner hinter dem Fächer und kommen von dort wieder hervor.
function pose(offset: number) {
  const d = Math.abs(offset);
  const side = Math.sign(offset);
  const lift = Math.sin(Math.PI * Math.min(d, 1));
  const edge = d <= 1 ? Math.sin(d * Math.PI / 2) : (2 - d) ** 2;
  const x = side * (57.6 * edge + 6.5 * lift);
  const y = 2.4 * Math.min(d, 1) - 4 * lift - 5 * Math.max(0, d - 1);
  const tilt = side * (12 * edge - 2 * lift);
  const scale = 1 - .196 * Math.min(d, 1) - .14 * Math.max(0, d - 1);
  return {
    transform: `translate3d(${x}%, ${y}%, 0) rotate(${tilt}deg) scale(${scale})`,
    zIndex: d < .5 ? '3' : d <= 1 ? '2' : '1',
  };
}

type Drag = {
  id: number; x: number; y: number; time: number; width: number;
  axis?: 'x' | 'y'; origin: number; reduced: boolean;
};

export function useHeroFan(count: number) {
  const [selected, setSelected] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const initial = count >= 3 ? 1 : 0;
  const current = selected !== null && selected < count ? selected : initial;
  const deck = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const position = useRef(current);
  const frame = useRef(0);
  const sliderJump = useRef(false);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Nur die Bewegung überschreibt die statische, bereits vom Server gesetzte
  // Position. Weder React noch das Layout laufen für jeden Fingerpunkt mit.
  function draw(at: number, resting = false) {
    position.current = at;
    const root = deck.current;
    if (!root) return;
    root.toggleAttribute('data-moving', !resting);
    for (let i = 0; i < root.children.length; i++) {
      const node = root.children[i] as HTMLElement;
      const offset = distance(i - at, count);
      const visible = Math.abs(offset) < 2;
      if (resting) {
        node.style.transform = node.style.zIndex = node.style.visibility = '';
      } else {
        node.style.visibility = visible ? 'visible' : 'hidden';
        if (visible) Object.assign(node.style, pose(offset));
      }
    }
  }

  function goTo(index: number, fromSlider = false) {
    sliderJump.current = fromSlider;
    cancelAnimationFrame(frame.current);
    const next = ((index % count) + count) % count;
    if (next !== current) setSelected(next);
    setStarted(true);
    const from = position.current;
    const steps = distance(next - from, count);
    if (!steps || count < 3 || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      draw(next, true);
      return;
    }
    const start = performance.now();
    const duration = Math.min(460, 155 + 185 * Math.sqrt(Math.abs(steps)));
    const animate = (now: number) => {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) return draw(next, true);
      draw(from + steps * (1 - (1 - t) ** 3));
      frame.current = requestAnimationFrame(animate);
    };
    animate(start);
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || count < 2) return;
    suppressClick.current = false;
    cancelAnimationFrame(frame.current);
    drag.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp,
      width: e.currentTarget.clientWidth, origin: position.current,
      reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    };
    if (e.target instanceof Element) e.target.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (gesture?.id !== e.pointerId) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if (!gesture.axis) {
      if (Math.hypot(dx, dy) < 7) return;
      gesture.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (gesture.axis === 'x') setStarted(true);
      suppressClick.current = true;
    }
    if (gesture.axis !== 'x' || count < 3 || gesture.reduced) return;
    // Am Ende der Geste nimmt der Widerstand zu. Auch ein langer Zug
    // bewegt den Fächer höchstens eine Empfehlung weiter.
    const delta = Math.tanh(dx / (gesture.width * .46));
    draw(gesture.origin - delta);
  }

  function finish(e: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (gesture?.id !== e.pointerId) return;
    drag.current = null;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if (Math.hypot(dx, dy) > 10) suppressClick.current = true;
    const horizontal = gesture.axis !== 'y' && Math.abs(dx) > Math.abs(dy);
    const flick = Math.abs(dx) >= 20 && Math.abs(dx) > .45 * (e.timeStamp - gesture.time);
    if (e.type === 'pointerup' && horizontal && (Math.abs(dx) >= 32 || flick)) {
      // Einen langen Sprung am Regler kann man am sichtbaren Motiv
      // übernehmen. Direkt aufeinanderfolgende Wischer zählen je eine Karte.
      const far = sliderJump.current && Math.abs(distance(current - gesture.origin, count)) > 1;
      goTo((far ? Math.round(gesture.origin) : current) - Math.sign(dx));
    } else if (deck.current?.hasAttribute('data-moving')) {
      goTo(current);
    }
  }

  function cardProps(index: number, id: string) {
    const offset = distance(index - current, count);
    const visible = Math.abs(offset) <= 1;
    const placement = visible ? pose(offset) : undefined;
    return {
      'data-hero-card': visible ? id : undefined,
      tabIndex: visible ? 0 : -1,
      style: { '--pose': placement?.transform, '--layer': placement?.zIndex } as CSSProperties,
      onClick: (event: React.MouseEvent) => {
        if (!suppressClick.current || event.detail === 0) goTo(index);
      },
    };
  }

  return {
    current, started, changed: selected !== null, selectFromSlider: (index: number) => goTo(index, true), cardProps,
    deckProps: { ref: deck, onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish },
  };
}

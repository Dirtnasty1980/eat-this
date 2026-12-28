import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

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
  // Am Rand läuft die Bewegung flach aus, ohne die Zielposition
  // zu überschreiten. Die äußeren Karten bleiben fast gleich groß.
  const edge = Math.min(d, 1);
  const behind = Math.max(0, d - 1);
  const retreat = behind * behind * (3 - 2 * behind);
  // Beim Ebenenwechsel liegen die beiden Motive nebeneinander.
  // Dadurch wechselt keine sichtbare Bildfläche plötzlich den Besitzer.
  const spread = Math.sin(Math.min(edge / .55, 1) * Math.PI / 2);
  const x = side * 49.5 * (spread - retreat);
  const y = 2 * edge - 4 * retreat;
  const tilt = side * 9 * (edge ** 4 - retreat);
  const scale = 1 - .09 * edge - .19 * retreat;
  return {
    x, y, tilt, scale,
    transform: `translate3d(${x}%, ${y}%, 0) rotate(${tilt}deg) scale(${scale})`,
    zIndex: d < .5 ? '3' : d <= 1 ? '2' : '1',
  };
}

type Drag = {
  id: number; x: number; y: number; time: number; width: number;
  axis?: 'x' | 'y'; origin: number; reduced: boolean;
  held?: { card: HTMLElement; cx: number; cy: number; width: number; height: number };
};

// Den Druckpunkt in Kartenkoordinaten zurückrechnen. Die Maße stammen
// vom Aufsetzen des Fingers, die Bewegung aus derselben Pose wie im Fächer.
function tiltPaper(held: NonNullable<Drag['held']>, e: PointerEvent, placement: ReturnType<typeof pose>) {
  const { card, cx, cy, width, height } = held;
  const dx = e.clientX - cx - width * placement.x / 100;
  const dy = e.clientY - cy - height * placement.y / 100;
  const angle = placement.tilt * Math.PI / 180;
  const relative = (value: number) => Math.max(-1, Math.min(1, value * 2 / placement.scale));
  const x = relative((dx * Math.cos(angle) + dy * Math.sin(angle)) / width);
  const y = relative((dy * Math.cos(angle) - dx * Math.sin(angle)) / height);
  card.style.setProperty('--hold-x', `${-y * 6}deg`);
  card.style.setProperty('--hold-y', `${x * 7}deg`);
  card.style.setProperty('--hold-shadow', `${-x * 6}px ${11 - y * 4}px`);
  card.setAttribute('data-held', '');
}

function releasePaper(gesture: Drag) {
  const card = gesture.held?.card;
  if (!card) return;
  card.removeAttribute('data-held');
  for (const prop of ['--hold-x', '--hold-y', '--hold-shadow']) card.style.removeProperty(prop);
  gesture.held = undefined;
}

export function useHeroFan(count: number) {
  const [selected, setSelected] = useState(count >= 3 ? 1 : 0);
  const [started, setStarted] = useState(false);
  const current = selected < count ? selected : 0;
  const deck = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const position = useRef(current);
  const frame = useRef(0);
  const focusFront = useRef(false);

  useLayoutEffect(() => {
    if (!focusFront.current) return;
    focusFront.current = false;
    deck.current?.querySelector('a')?.focus({ preventScroll: true });
  }, [current]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Nur die Bewegung überschreibt die statische, bereits vom Server gesetzte
  // Position. Weder React noch das Layout laufen für jeden Fingerpunkt mit.
  function draw(at: number, resting = false, pointer?: PointerEvent) {
    position.current = at;
    const root = deck.current;
    if (!root) return;
    root.toggleAttribute('data-moving', !resting);
    // Auf halbem Weg liegt die Oberkante der beiden Karten etwas höher.
    const fan = root.parentElement;
    if (resting) fan?.style.removeProperty('--grip-lift');
    else fan?.style.setProperty('--grip-lift', `${-38 * Math.abs(Math.sin(at * Math.PI))}%`);
    for (let i = 0; i < root.children.length; i++) {
      const node = root.children[i] as HTMLElement;
      const offset = distance(i - at, count);
      const visible = Math.abs(offset) < 2;
      if (resting) {
        node.style.transform = node.style.zIndex = node.style.visibility = '';
      } else {
        node.style.visibility = visible ? 'visible' : 'hidden';
        if (!visible) continue;
        const placement = pose(offset);
        node.style.transform = placement.transform;
        node.style.zIndex = placement.zIndex;
        const held = drag.current?.held;
        if (pointer && held?.card === node) tiltPaper(held, pointer, placement);
      }
    }
  }

  function goTo(index: number) {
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
    const duration = Math.min(360, 140 + 205 * Math.sqrt(Math.abs(steps)));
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
    e.currentTarget.removeAttribute('data-dragged');
    cancelAnimationFrame(frame.current);
    drag.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp,
      width: e.currentTarget.clientWidth, origin: position.current,
      reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    };
    if (e.target instanceof Element) {
      const card = e.target.closest<HTMLElement>('[data-hero-card]');
      if (card && !drag.current.reduced) {
        const box = e.currentTarget.getBoundingClientRect();
        const width = card.offsetWidth;
        const height = card.offsetHeight;
        const index = Array.from(e.currentTarget.children).indexOf(card);
        drag.current.held = { card, width, height, cx: box.left + box.width / 2, cy: box.top + height / 2 };
        tiltPaper(drag.current.held, e, pose(distance(index - position.current, count)));
      }
      e.target.setPointerCapture(e.pointerId);
    }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== e.pointerId) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if (!gesture.axis) {
      if (Math.hypot(dx, dy) < 7) return;
      gesture.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (gesture.axis === 'x') setStarted(true);
      else releasePaper(gesture);
      e.currentTarget.setAttribute('data-dragged', '');
    }
    if (gesture.axis !== 'x' || count < 3 || gesture.reduced) return;
    // Am Ende der Geste nimmt der Widerstand zu. Auch ein langer Zug
    // bewegt den Fächer höchstens eine Empfehlung weiter.
    const delta = Math.tanh(dx / (gesture.width * .75));
    draw(gesture.origin - delta, false, e);
  }

  function finish(e: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== e.pointerId) return;
    releasePaper(gesture);
    drag.current = null;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if (Math.hypot(dx, dy) > 10) e.currentTarget.setAttribute('data-dragged', '');
    const horizontal = gesture.axis !== 'y' && Math.abs(dx) > Math.abs(dy);
    const flick = Math.abs(dx) >= 20 && Math.abs(dx) > .45 * (e.timeStamp - gesture.time);
    if (e.type === 'pointerup' && horizontal && (Math.abs(dx) >= 32 || flick)) {
      goTo(current - Math.sign(dx));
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
      style: { '--pose': placement?.transform, '--layer': placement?.zIndex } as CSSProperties,
      events: {
        tabIndex: visible ? 0 : -1,
        onClick: (event: React.MouseEvent) => {
          if (event.detail !== 0 && deck.current?.hasAttribute('data-dragged')) {
            event.preventDefault();
          } else if (index !== current) {
            focusFront.current = event.detail === 0;
            goTo(index);
          }
        },
        onKeyDown: (event: React.KeyboardEvent) => {
          if (count < 2 || event.altKey || event.metaKey || event.ctrlKey) return;
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          focusFront.current = true;
          goTo(current + (event.key === 'ArrowRight' ? 1 : -1));
        },
      },
    };
  }

  return {
    current, started, cardProps,
    deckProps: { ref: deck, onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish },
  };
}

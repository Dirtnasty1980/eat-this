import styles from './Welcome.module.css';

function measure(node: HTMLElement) {
  const box = node.getBoundingClientRect();
  const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
  const angle = (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
  const scale = Math.hypot(matrix.a, matrix.b);
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    width: node.offsetWidth * scale,
    angle,
  };
}

type Pose = ReturnType<typeof measure>;

function pose({ x, y, angle, width }: Pose, tilt = 0) {
  return `translate3d(${x}px,${y}px,0) translate(-50%,-50%) perspective(1000px) rotateZ(${angle}deg) rotateY(${tilt}deg) scale(${width / 360})`;
}

// Die drei Ebenen fliegen unabhängig über die Falz des Albums. Dadurch
// schneidet dessen overflow:hidden die Karten beim Anflug nicht ab.
export function flyToCover(panel: HTMLElement) {
  if (!panel.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = styles.transfer;
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.coverFlight = '';
  const flights = (['left', 'right', 'front'] as const).flatMap((position, order) => {
    const button = panel.querySelector<HTMLElement>(`[data-position="${position}"]`);
    const image = button?.querySelector('img');
    if (!button || !image || !image.naturalWidth) return [];
    // Auch ein früher Klick während der Öffnung startet vom aufgefächerten Pack.
    for (const animation of button.getAnimations({ subtree: true })) animation.finish();
    const start = measure(button);
    const card = image.cloneNode(false) as HTMLImageElement;
    card.width = 360;
    card.height = 495;
    card.style.transform = pose(start);
    layer.append(card);
    return [{ card, start, order, position }];
  });
  if (!flights.length) return;
  document.body.append(layer);
  let frame = 0;
  let targets: HTMLImageElement[] = [];
  function cleanup() {
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    window.removeEventListener('resize', cleanup);
    window.removeEventListener('pagehide', cleanup);
    targets.forEach((target) => target.style.removeProperty('visibility'));
    layer.remove();
  }
  const timeout = window.setTimeout(cleanup, 3000);
  window.addEventListener('resize', cleanup);
  window.addEventListener('pagehide', cleanup);
  // Bei einer Anmeldung außerhalb des Profils wird das Album erst mit
  // dem Routenwechsel montiert. Nur auf die identischen Motive landen.
  function land() {
    const fan = document.querySelector<HTMLElement>('[data-album-fan]');
    const matches = flights.map(({ position, card }) => {
      const target = fan?.querySelector<HTMLImageElement>(`[data-cover-position="${position}"]`);
      return target?.src === card.src && target.offsetWidth ? target : null;
    });
    if (!fan || matches.some((target) => !target)) {
      frame = requestAnimationFrame(land);
      return;
    }
    clearTimeout(timeout);
    targets = matches as HTMLImageElement[];
    const bounds = fan.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > innerHeight) {
      fan.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    const ends = targets.map(measure);
    targets.forEach((target) => {
      target.style.visibility = 'hidden';
    });
    fan.parentElement?.animate(
      [
        { opacity: 0.18, transform: 'translateY(16px) scale(.97)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 420, easing: 'cubic-bezier(.16,.76,.22,1)' }
    );
    const animations = flights.map(({ card, start, order }, i) => {
      const end = ends[i];
      const side = [-1, 1, 0][order];
      const lift = Math.min(innerHeight * 0.105, 94);
      const spread = innerWidth < 600 ? -0.035 : 0.1;
      const apex = {
        x: start.x + (end.x - start.x) * 0.43 + side * start.width * spread,
        y: Math.max(
          start.width * 0.52,
          start.y + (end.y - start.y) * 0.42 - lift * (order === 2 ? 1 : 0.72)
        ),
        width: start.width * 0.83 + end.width * 0.22,
        angle: start.angle + side * (innerWidth < 600 ? 4 : 8) - 4,
      };
      return card.animate(
        [
          { transform: pose(start), easing: 'cubic-bezier(.28,0,.53,.78)' },
          {
            offset: 0.38,
            transform: pose(apex, side * 11 + 5),
            boxShadow: '0 18px 32px #27100942',
            easing: 'cubic-bezier(.3,.57,.23,1)',
          },
          {
            offset: 0.87,
            transform: pose({
              ...end,
              y: end.y + 3,
              width: end.width * 0.987,
              angle: end.angle + 1,
            }),
            easing: 'ease-out',
          },
          { transform: pose(end), boxShadow: '0 6px 12px #190e0036' },
        ],
        { delay: order * 68, duration: 740, fill: 'both' }
      );
    });
    void Promise.allSettled(animations.map((a) => a.finished)).then(cleanup);
  }
  frame = requestAnimationFrame(land);
}

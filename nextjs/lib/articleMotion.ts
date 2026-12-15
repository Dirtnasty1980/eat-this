/**
 * Nur die gestalteten Verweise bewegen sich: Magazine und das
 * Booster-Pack. Lesetext, Kapitel, Fotos und Map-Links bleiben wie in den
 * 032c-Referenzartikeln beim Scrollen ruhig. IntersectionObserver löst jede
 * Szene einmal aus, ohne Scroll-Schleife. Reduced Motion und der bestehende
 * CSS-Auftritt des Kopfs bleiben erhalten.
 */

import gsap from 'gsap';

interface Scene {
  trigger: Element;
  timeline: gsap.core.Timeline;
  targets: Element[];
}

/** Gelandet, gibt das Element seinen Transform an das Stylesheet zurück —
 *  sonst schlüge der Inline-Transform den Hover. Läuft die Szene rückwärts,
 *  setzt GSAP ihn wieder. */
function handBack(timeline: gsap.core.Timeline, el: HTMLElement): gsap.core.Timeline {
  return timeline.eventCallback('onComplete', () => gsap.set(el, { clearProps: 'transform' }));
}

/** Einzelne Magazinempfehlung im Lesetext: nur das Cover wird eingeschoben.
 * Der unbewegte Link ist der Trigger; Titel und Trefferfläche bleiben stehen. */
function issue(card: HTMLElement): Scene | null {
  const cover = card.querySelector<HTMLElement>('[data-motion-part="cover"]');
  if (!cover) return null;
  gsap.set(cover, { x: -64, y: 16, rotation: -8 });
  const timeline = gsap
    .timeline({ paused: true })
    .to(cover, { x: 0, y: 0, rotation: 0, duration: 0.75, ease: 'power3.out' });
  return { trigger: card, timeline: handBack(timeline, cover), targets: [cover] };
}

/** Das Pack bleibt durchgehend sichtbar und neigt sich beim Eintreten leicht. */
function toss(board: HTMLElement): Scene | null {
  const pack = board.querySelector<HTMLElement>('[data-motion-part="pack"]');
  if (!pack) return null;
  gsap.set(pack, { y: 8, rotation: 4 });
  const timeline = gsap
    .timeline({ paused: true })
    .to(pack, { y: 0, rotation: 0, duration: 0.75, ease: 'power3.out' });
  return { trigger: board, timeline: handBack(timeline, pack), targets: [pack] };
}

function scenesOf(root: HTMLElement): Scene[] {
  const scenes: (Scene | null)[] = [];
  root.querySelectorAll<HTMLElement>('[data-motion="issue"]').forEach((el) => scenes.push(issue(el)));
  root.querySelectorAll<HTMLElement>('[data-motion="toss"]').forEach((el) => scenes.push(toss(el)));
  return scenes.filter((scene): scene is Scene => scene !== null);
}

export function armArticleMotion(root: HTMLElement): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {};

  // Ein Tab, der nicht zu sehen ist (im Hintergrund geöffnet, die Vorschau
  // der Desktop-App), lässt keine Animation laufen — was hier versteckt
  // würde, bliebe unsichtbar. Scharf wird erst, wenn der Tab sichtbar ist.
  let disarm: (() => void) | null = null;
  const armWhenVisible = () => {
    if (disarm || document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', armWhenVisible);
    disarm = armScenes(root);
  };
  document.addEventListener('visibilitychange', armWhenVisible);
  armWhenVisible();

  return () => {
    document.removeEventListener('visibilitychange', armWhenVisible);
    disarm?.();
  };
}

function armScenes(root: HTMLElement): () => void {
  const scenes = scenesOf(root);
  const byTrigger = new Map(scenes.map((scene) => [scene.trigger, scene]));
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const scene = byTrigger.get(entry.target);
        if (!scene) continue;
        const { timeline } = scene;
        const below = entry.boundingClientRect.top > 0;
        if (!entry.isIntersecting && below) continue;
        io.unobserve(entry.target);
        byTrigger.delete(entry.target);
        if (entry.isIntersecting) timeline.play();
        else timeline.progress(1);
      }
    },
    // Erst, wenn ein Stück wirklich im Bild ist — nicht schon an der Kante.
    { rootMargin: '0px 0px -12% 0px' }
  );
  scenes.forEach((scene) => io.observe(scene.trigger));

  return () => {
    io.disconnect();
    for (const scene of scenes) {
      scene.timeline.kill();
      gsap.set(scene.targets, { clearProps: 'transform' });
    }
  };
}

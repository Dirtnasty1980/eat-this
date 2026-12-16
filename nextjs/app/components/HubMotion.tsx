'use client';

import { whileVisible } from './whileVisible';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { appScroller } from '@/lib/dom/appScroller';
import { onFirstView } from '@/lib/home/dealIn';

/* Bewusst ohne ScrollTrigger: das Plugin hält ab dem Registrieren eine leere
   requestAnimationFrame-Schleife am Laufen, auf jeder Seite, und selbst reine
   Compositor-Animationen kosten dann in jedem Frame Stil-Neuberechnungen.
   Ausgelöst wird per IntersectionObserver. */
gsap.registerPlugin(useGSAP);

/**
 * The hero cards and the magazine are immediately visible. This controller
 * handles the entrance of the districts map (lib/home/dealIn.ts) and the signup
 * demonstration (the FAQ opens in CSS,
 * HubFaq). Reduced motion always leaves the content in its resting state.
 */

/**
 * Starter Pack: Sobald die Tafel ins Bild kommt, tippt sich eine Adresse ins
 * Feld, „Anmelden" wird gedrückt, das Feld leert sich wieder. Getippt wird in
 * den Platzhalter, nie in den Wert: Es wird nichts abgeschickt, nichts
 * validiert, und wer selbst ins Feld tippt, bricht die Vorführung sofort ab.
 * Sie läuft in Schleife, solange die Tafel im Bild ist: tippen, drücken,
 * leeren, kurz Pause, von vorn. Nach eigenem Tippen erst wieder, wenn die Tafel
 * neu ins Bild kommt. Feld und Knopf werden bei jedem Lauf neu gesucht, Fokus
 * und Eingabe an der Section abgefangen: Nach einem Absenden baut LoginBoard
 * das Formular über die „Mail gesendet"-Ansicht neu, gemerkte Knoten wären dann
 * tot.
 */
const DEMO_ADDRESS = 'hunger@eatthisdot.com';

function armSignupDemo(): () => void {
  const section = document.querySelector<HTMLElement>('[data-hub-starter]');
  if (!section || typeof IntersectionObserver === 'undefined') return () => {};
  const isField = (el: EventTarget | null): el is HTMLInputElement =>
    el instanceof HTMLInputElement && el.type === 'email';
  // Die Knoten des laufenden Durchgangs, damit `reset` genau sie zurücksetzt.
  let shown: { input: HTMLInputElement; submit: HTMLButtonElement; original: string } | null = null;
  let timers: number[] = [];
  let active = false;
  const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));
  const reset = () => {
    timers.forEach(clearTimeout);
    timers = [];
    if (!shown) return;
    shown.input.placeholder = shown.original;
    shown.input.removeAttribute('data-demo-typing');
    shown.submit.removeAttribute('data-pressing');
    shown = null;
  };
  const stop = () => {
    active = false;
    reset();
  };
  const run = () => {
    if (!active) return;
    const input = section.querySelector<HTMLInputElement>('input[type="email"]');
    const submit = section.querySelector<HTMLButtonElement>('button[type="submit"]');
    // Kein Formular (gerade „Mail gesendet"), oder jemand ist im Feld.
    if (!input || !submit || input.value || document.activeElement === input) {
      stop();
      return;
    }
    reset();
    shown = { input, submit, original: input.placeholder };
    input.setAttribute('data-demo-typing', '');
    input.placeholder = '';
    let t = 400;
    for (let i = 1; i <= DEMO_ADDRESS.length; i++) {
      // Ungleichmässig wie echtes Tippen: tick, tick — tick.
      t += 55 + ((i * 37) % 70);
      later(() => (input.placeholder = DEMO_ADDRESS.slice(0, i)), t);
    }
    later(() => submit.setAttribute('data-pressing', ''), t + 450);
    later(() => submit.removeAttribute('data-pressing'), t + 1250);
    later(() => {
      input.placeholder = '';
    }, t + 1000);
    // Leeren, kurz Pause mit dem echten Platzhalter, dann von vorn.
    later(() => {
      reset();
      later(run, 1800);
    }, t + 1700);
  };
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) stop();
        else if (!active) {
          active = true;
          run();
        }
      }),
    { rootMargin: '0px 0px -30% 0px' }
  );
  io.observe(section);
  const interrupt = (e: Event) => {
    if (isField(e.target)) stop();
  };
  section.addEventListener('focusin', interrupt);
  section.addEventListener('input', interrupt);
  return () => {
    io.disconnect();
    section.removeEventListener('focusin', interrupt);
    section.removeEventListener('input', interrupt);
    stop();
  };
}

/** Die Bezirke: die Berlin-Karte landet wie eine hingeworfene Karte, die
 *  Namen rutschen nacheinander auf ihre Zeilen. */
function armDistrictsDeal(): () => void {
  const section = document.querySelector<HTMLElement>('[data-hub-districts]');
  const map = section?.querySelector<HTMLElement>('[data-districts-map]');
  if (!section || !map) return () => {};
  const large = () =>
    Array.from(section.querySelectorAll<HTMLElement>('[data-districts-large] > a'));
  const small = () =>
    Array.from(section.querySelectorAll<HTMLElement>('[data-districts-small] > a'));
  let timeline: gsap.core.Timeline | null = null;
  const stop = onFirstView(
    section,
    () => {
      gsap.set(map, { y: 90, rotation: 8, scale: 0.88 });
      gsap.set(large(), { yPercent: 70, rotation: -4 });
      gsap.set(small(), { y: 26 });
    },
    () => {
      timeline = gsap
        .timeline({ defaults: { ease: 'power3.out' } })
        .to(
          map,
          {
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 1.05,
            ease: 'back.out(1.3)',
            clearProps: 'transform',
          },
          0
        )
        .to(
          large(),
          { yPercent: 0, rotation: 0, duration: 0.8, stagger: 0.08, clearProps: 'transform' },
          0.1
        )
        .to(small(), { y: 0, duration: 0.5, stagger: 0.04, clearProps: 'transform' }, 0.45);
    }
  );
  return () => {
    stop();
    timeline?.kill();
    gsap.set([map, ...large(), ...small()], { clearProps: 'transform' });
  };
}

/** Preload individual photos shortly before they enter the scroll viewport. */
function armPreload(): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target as HTMLImageElement;
        if (img.getClientRects().length === 0) continue;
        io.unobserve(img);
        img.loading = 'eager';
      }
    },
    { root: appScroller(), rootMargin: '300px 0px' }
  );
  document
    .querySelectorAll(':is([data-hub-magazine], [data-hub-musteats], [data-hub-districts]) img[loading="lazy"]')
    .forEach((img) => io.observe(img));
  return () => io.disconnect();
}

/** Older WebKit has no CSS view timelines. Only follow scroll while in view. */
function armPortrait() {
  if (typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()')) return () => {};
  const frame = document.querySelector<HTMLElement>('[data-faq-portrait]');
  const image = frame?.querySelector('img');
  if (!frame || !image || typeof IntersectionObserver === 'undefined') return () => {};
  const stop = whileVisible(frame, () => {
    const rect = frame.getBoundingClientRect();
    const progress = (window.innerHeight - rect.top - .15 * rect.height) / (window.innerHeight + .7 * rect.height);
    const y = Math.max(-1, Math.min(1, 2 * progress - 1));
    image.style.transform = `translateY(${y * 2.6}%) scale(${1.02 + .035 * Math.abs(y)})`;
  });
  return () => {
    stop();
    image.style.removeProperty('transform');
  };
}

function armCardFoil() {
  if (typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()')) return;
  const deck = document.querySelector<HTMLElement>('[data-hub-musteats] ul');
  if (!deck || typeof IntersectionObserver === 'undefined') return;
  const slides = Array.from(deck.children) as HTMLElement[];
  const stop = whileVisible(deck, () => {
    // Match view() from first entry to full exit, reading before writing.
    const height = window.innerHeight;
    const positions = slides.map(slide => {
      const rect = slide.getBoundingClientRect();
      return Math.max(0, Math.min(1, rect.bottom / (height + rect.height)));
    });
    slides.forEach((slide, i) => slide.style.setProperty('--glint-x', `${100 * positions[i]}%`));
  });
  return () => {
    stop();
    slides.forEach(slide => slide.style.removeProperty('--glint-x'));
  };
}

/** Measure the fixed card, rotate only its face so the hit area stays put. */
function armHeroTilt() {
  const cards = document.querySelectorAll<HTMLElement>('[data-hero-card]');
  const move = (event: PointerEvent) => {
    const card = event.currentTarget as HTMLElement;
    const rect = card.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    card.style.setProperty('--tilt-x', `${(0.5 - y) * 18}deg`);
    card.style.setProperty('--tilt-y', `${(x - 0.5) * 22}deg`);
    card.style.setProperty('--glint', `${15 + x * 70}% ${y * 100}%`);
    card.setAttribute('data-tilted', '');
  };
  const reset = (event: PointerEvent) => {
    (event.currentTarget as HTMLElement).removeAttribute('data-tilted');
  };
  cards.forEach(card => {
    card.addEventListener('pointerenter', move);
    card.addEventListener('pointermove', move);
    card.addEventListener('pointerleave', reset);
    card.addEventListener('pointercancel', reset);
  });
  return () => cards.forEach(card => {
    card.removeEventListener('pointerenter', move);
    card.removeEventListener('pointermove', move);
    card.removeEventListener('pointerleave', reset);
    card.removeEventListener('pointercancel', reset);
    card.removeAttribute('data-tilted');
    for (const key of ['--tilt-x', '--tilt-y', '--glint']) card.style.removeProperty(key);
  });
}

export default function HubMotion() {
  useGSAP(() => {
    const stopPreload = armPreload();
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const stops = [armHeroTilt(), armPortrait(), armDistrictsDeal(), armSignupDemo()];
      return () => stops.forEach((stop) => stop());
    });
    mm.add('(hover: none) and (prefers-reduced-motion: no-preference)', armCardFoil);
    return () => {
      stopPreload();
      mm.revert();
    };
  });

  return null;
}

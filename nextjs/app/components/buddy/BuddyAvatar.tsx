'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './BuddyAvatar.module.css';

// Both sheets have four columns. Small changes use only the face patch.
// The full drawings share the same neckline and shoulders.
const expressions = [
  'sceptical', 'left', 'down', 'blink',
  'up', 'doubt', 'savour', 'surprise',
  'eyesLeft', 'side', 'eyesDown', 'eyesUp',
  'quickBlink', 'raised', 'reading', 'brow',
  'deadpan', 'gasp', 'caught', 'squint',
  'sour', 'crestfallen', 'stern', 'content',
  'squeeze', 'startled', 'pucker', 'yawn',
  'smile', 'smirk', 'wink', 'delighted',
  'pleased', 'bright', 'smileLeft', 'halfWink',
] as const;
const gestures = [
  'dip', 'inhale', 'chinUp', 'sniff', 'tilt', 'peek', 'straighten', 'nod',
  'chuckle', 'laughLift', 'laughOpen', 'laughPeak',
  'catchBreath', 'laughLower', 'laughAgain', 'laughFade',
] as const;
const frames = [...expressions, ...gestures];
type Frame = typeof frames[number];
type Beat = readonly [frame: Frame, holdMs: number, x?: number, y?: number];

// Hold the smile while the left eyelid closes and opens.
const wink = [
  ['smirk', 230], ['halfWink', 65], ['wink', 165], ['halfWink', 65],
  ['smirk', 325], ['smile', 240],
] as const satisfies readonly Beat[];

const cardReactions = [
  [['eyesDown', 150], ['nod', 140], ['pleased', 410], ['smile', 210]],
  [['eyesDown', 160], ['raised', 160], ['smirk', 410], ['smile', 240]],
  [['eyesDown', 165], ...wink],
] as const satisfies readonly (readonly Beat[])[];

// Two bursts with a short intake of breath, then a smaller chuckle on the way down.
const laugh = [
  ['bright', 125], ['chuckle', 95], ['laughLift', 75], ['laughOpen', 100],
  ['laughPeak', 185], ['catchBreath', 125], ['laughOpen', 95], ['laughPeak', 145],
  ['catchBreath', 85], ['laughLower', 80], ['laughAgain', 150], ['laughFade', 110],
  ['delighted', 130], ['smile', 100],
] as const satisfies readonly Beat[];

// Position each drawing against the bottom edge. The eyes move first.
// He ducks when caught, then pops up a little further to the left.
const entrance = [
  ['sceptical', 230, 9, 53], ['eyesLeft', 125, 9, 53], ['side', 215, 9, 53],
  ['raised', 160, 9, 51], ['caught', 95, 9, 49],
  ['blink', 54, 8, 57], ['dip', 60, 6, 73], ['dip', 140, 3, 83],
  ['inhale', 55, -2, 73], ['peek', 65, -5, 51], ['peek', 260, -5, 40],
  ['tilt', 70, -4, 43], ['straighten', 60, -3, 32], ['surprise', 55, -1, 15],
  ['gasp', 65, 0, 4], ['chinUp', 95], ['nod', 90], ['deadpan', 275],
  ['smirk', 145], ...laugh, ['smile', 280],
] as const satisfies readonly Beat[];

const sequences = {
  idle: [['sceptical', 710], ['eyesLeft', 180], ['side', 350], ['quickBlink', 95]],
  greeting: [['sceptical', 360], ['eyesLeft', 210], ['side', 350], ['blink', 105],
    ['smile', 180], ...laugh, ['smirk', 410], ['smile', 235], ['sceptical', 430]],
  listening: [['eyesDown', 195], ['reading', 530], ['blink', 90], ['down', 1650]],
  pizza: [['eyesLeft', 160], ['left', 310], ['savour', 340], ['inhale', 95],
    ['chinUp', 220], ['sniff', 140], ['inhale', 115], ['pleased', 410], ['smileLeft', 540]],
  date: [['eyesLeft', 210], ['quickBlink', 90], ['brow', 210], ['tilt', 450],
    ['peek', 260], ['straighten', 100], ...wink],
  surprise: [['eyesUp', 145], ['up', 155], ['surprise', 120], ['gasp', 480],
    ['startled', 210], ['blink', 105], ['squint', 440]],
  thinking: [['eyesUp', 240], ['up', 780], ['quickBlink', 95], ['doubt', 1150]],
  talking: [['eyesLeft', 150], ['side', 410], ['sceptical', 310], ['brow', 530], ['quickBlink', 85]],
  happy: laugh,
} as const satisfies Record<string, readonly Beat[]>;

export type BuddyMood = keyof typeof sequences;

// A take includes anticipation, a held expression and a return to neutral.
// Alternate head movement with close facial acting, varying the rest between takes.
const takes = [
  [['eyesLeft', 165], ['doubt', 260], ['tilt', 420], ['peek', 275],
    ['straighten', 115], ['gasp', 365], ['quickBlink', 95], ['squint', 510]],
  [['eyesDown', 150], ['stern', 210], ['pucker', 130], ['sour', 470],
    ['squeeze', 120], ['sour', 190], ['blink', 105], ['deadpan', 460]],
  [['eyesLeft', 145], ['smileLeft', 385], ['smile', 180], ...laugh, ['pleased', 340], ['smile', 380]],
  [['reading', 290], ['blink', 85], ['dip', 150], ['inhale', 105],
    ['chinUp', 160], ['sniff', 280], ['chinUp', 90], ['inhale', 115], ['content', 480]],
  [['eyesUp', 155], ['raised', 270], ['deadpan', 380], ['yawn', 460],
    ['gasp', 180], ['caught', 340], ['quickBlink', 95], ['eyesLeft', 230]],
  [['eyesLeft', 180], ['left', 270], ['brow', 190], ['squint', 360],
    ['nod', 115], ['dip', 110], ['nod', 95], ['savour', 370], ['smileLeft', 410], ...wink],
  [['eyesDown', 185], ['down', 320], ['crestfallen', 410], ['quickBlink', 90],
    ['startled', 275], ['surprise', 165], ['blink', 95], ['brow', 370]],
] as const satisfies readonly (readonly Beat[])[];

export default function BuddyAvatar({ mood, lazy = false, paused = false, peek, cardIndex }: {
  mood: BuddyMood;
  lazy?: boolean;
  paused?: boolean;
  peek?: 'edge' | 'cards';
  cardIndex?: number;
}) {
  const [ready, setReady] = useState(false);
  const stage = useRef<HTMLSpanElement>(null);
  const face = useRef<HTMLImageElement>(null);
  const expression = useRef<HTMLSpanElement>(null);
  const glance = cardIndex !== undefined;
  const lastCard = useRef(cardIndex);
  const reactToCard = useRef<((index: number) => void) | null>(null);

  // Erst auf die ruhende Karte reagieren. Schnelle Wechsel ersetzen einander.
  useEffect(() => {
    const react = reactToCard.current;
    if (!ready || paused || !react || cardIndex === undefined || cardIndex === lastCard.current) return;
    const acknowledge = () => {
      if (reactToCard.current !== react) return;
      // Warten, bis Remy beim Auftauchen die Kartenkante erreicht.
      const drawing = stage.current?.firstElementChild as HTMLElement | null;
      if (drawing?.style.translate) timer = setTimeout(acknowledge, 90);
      else {
        lastCard.current = cardIndex;
        react(cardIndex);
      }
    };
    let timer = setTimeout(acknowledge, 380);
    return () => clearTimeout(timer);
  }, [cardIndex, ready, paused]);

  useEffect(() => {
    const portrait = face.current;
    const layer = expression.current;
    const box = stage.current;
    if (!portrait || !layer || !box) return;
    if (!window.matchMedia || !window.IntersectionObserver) {
      box.dataset.arrived = '';
      return;
    }
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let visible = false;
    let loading = false;
    let disposed = false;

    // Keep the decoded elements mounted. Using the same URLs as CSS backgrounds
    // can start fresh requests in WebKit at the moment the portrait is hidden.
    const faces = new Image();
    const heads = new Image();
    faces.alt = heads.alt = '';

    const update = () => {
      if (!visible || !motion.matches || document.hidden) {
        setReady(false);
        return;
      }
      if (faces.parentNode === layer) {
        setReady(true);
        return;
      }
      if (loading) return;
      loading = true;
      faces.src = '/buddy/expressions.webp';
      Promise.all([portrait.decode(), faces.decode()]).then(() => {
        loading = false;
        if (disposed || !visible || !motion.matches || document.hidden) return;
        layer.append(faces);
        setReady(true);
        heads.src = '/buddy/gestures.webp';
        heads.decode().then(() => {
          if (!disposed) layer.append(heads);
        }).catch(() => { /* Keep playing the facial expressions. */ });
      }).catch(() => {
        loading = false;
        box.dataset.arrived = '';
      });
    };
    const observer = new IntersectionObserver(([entry]) => {
      // Measure the fixed stage. Moving the drawing must not restart the take.
      if (!entry.isIntersecting) {
        visible = false;
        delete box.dataset.arrived;
      } else if (!peek || entry.intersectionRatio >= .72 || entry.intersectionRect.bottom >= entry.boundingClientRect.bottom - 1) {
        visible = true;
      }
      update();
    }, { threshold: peek ? [0, .72, 1] : 0 });
    observer.observe(box);
    motion.addEventListener?.('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      motion.removeEventListener?.('change', update);
      document.removeEventListener('visibilitychange', update);
      disposed = true;
      layer.replaceChildren();
    };
  }, [peek]);

  useLayoutEffect(() => {
    const layer = expression.current;
    const box = stage.current;
    const drawing = box?.firstElementChild as HTMLElement | null;
    if (!box || !layer || !drawing) return;
    if (paused || mood !== 'greeting') box.dataset.arrived = '';
    if (!ready || paused) return;
    const enter = peek && !box.hasAttribute('data-arrived');
    box.dataset.arrived = '';
    let timer: ReturnType<typeof setTimeout>;
    let take = 0;
    const play = (beats: readonly Beat[], done: () => void, index = 0) => {
      const [frame, hold, x = 0, y = 0] = beats[index];
      if (enter && beats === entrance) {
        // The middle card covers the lower third of the enlarged portrait.
        const offset = peek === 'cards' ? Math.max(-1, Math.min(6, x)) : x;
        const depth = peek === 'cards' ? Math.max(0, y - 34) : y;
        drawing.style.translate = offset || depth ? `${offset}% ${depth}%` : '';
      }
      const position = frames.indexOf(frame);
      const gesture = position >= expressions.length;
      const sheet = layer.children[gesture ? 1 : 0] as HTMLImageElement | undefined;
      if (sheet) {
        const cell = gesture ? position - expressions.length : position;
        const rows = (gesture ? gestures : expressions).length / 4;
        sheet.style.transform = `translate(${-(cell % 4) * 25}%, ${-Math.floor(cell / 4) * 100 / rows}%)`;
        layer.toggleAttribute('data-gesture', gesture);
        layer.dataset.frame = frame;
      }
      timer = setTimeout(() => {
        if (index + 1 < beats.length) play(beats, done, index + 1);
        else done();
      }, hold);
    };
    const nextTake = () => {
      const beats = takes[take % takes.length];
      // Nach der ersten Reaktion, dann nach jeder dritten, wechselt die Blickseite.
      const glanceAtCard = glance && take % 3 === 0;
      const side = take % 2 === 0 ? 'right' : 'left';
      take++;
      play(beats, () => {
        const rest = () => play([['sceptical', 550 + Math.random() * 900]], nextTake);
        if (!glanceAtCard) return rest();
        box.dataset.glance = side;
        play([['eyesLeft', 940], ['quickBlink', 95]], () => {
          delete box.dataset.glance;
          rest();
        });
      });
    };
    if (glance) {
      reactToCard.current = index => {
        clearTimeout(timer);
        delete box.dataset.glance;
        play(cardReactions[index % cardReactions.length], nextTake);
      };
    }
    play(enter ? entrance : sequences[mood], nextTake);
    return () => {
      reactToCard.current = null;
      clearTimeout(timer);
      delete box.dataset.glance;
      drawing.style.removeProperty('translate');
      layer.removeAttribute('data-gesture');
      delete layer.dataset.frame;
    };
  }, [ready, mood, paused, peek, glance]);

  return (
    <span ref={stage} className={styles.wrap} data-mood={mood} data-peek={peek} aria-hidden="true">
      <span className={styles.drawing}>
        <span className={styles.head}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={face} src="/buddy/remy.webp" alt="" width={1080} height={1080} loading={lazy ? 'lazy' : 'eager'} />
          <span ref={expression} className={styles.expression} />
        </span>
      </span>
    </span>
  );
}

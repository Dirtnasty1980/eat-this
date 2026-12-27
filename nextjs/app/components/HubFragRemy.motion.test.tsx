// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import BuddyAvatar from './buddy/BuddyAvatar';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('waits for decoding, leads with the eyes, and cancels on reduced motion and exit', async () => {
  vi.useFakeTimers();
  let notify!: IntersectionObserverCallback;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe() {}
    disconnect() {}
  });
  const visibility = (isIntersecting: boolean) =>
    notify([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => media);
  let decode!: () => void;
  const ready = new Promise<void>(resolve => { decode = resolve; });
  Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: () => ready });
  const { container, rerender } = render(<BuddyAvatar mood="greeting" />);
  const frame = () => container.querySelector('[data-frame]')?.getAttribute('data-frame');
  visibility(true);
  expect(frame()).toBeUndefined();
  await act(async () => decode());
  expect(frame()).toBe('sceptical');
  const sheets = [...container.querySelectorAll('[data-frame] img')];
  expect(sheets.map(img => img.getAttribute('src'))).toEqual([
    '/buddy/expressions.webp', '/buddy/gestures.webp',
  ]);
  vi.advanceTimersByTime(360);
  expect(frame()).toBe('eyesLeft');
  vi.advanceTimersByTime(210);
  expect(frame()).toBe('side');
  // Allow for the longest random rest between the first three takes.
  const seen = new Set<string | null | undefined>();
  for (let t = 0; t < 12000; t += 50) {
    vi.advanceTimersByTime(50);
    seen.add(frame());
  }
  for (const pose of ['smirk', 'laughPeak', 'tilt', 'peek', 'gasp', 'sour', 'smileLeft', 'delighted']) {
    expect(seen.has(pose), pose).toBe(true);
  }
  rerender(<BuddyAvatar mood="happy" />);
  const reaction: string[] = [];
  for (let t = 0; t < 1600; t += 50) {
    const current = frame();
    if (current && current !== reaction.at(-1)) reaction.push(current);
    vi.advanceTimersByTime(50);
  }
  expect(reaction).toEqual([
    'bright', 'chuckle', 'laughLift', 'laughOpen', 'laughPeak', 'catchBreath',
    'laughOpen', 'laughPeak', 'catchBreath', 'laughLower', 'laughAgain', 'laughFade',
    'delighted', 'smile',
  ]);
  expect(frame()).toBe('eyesLeft');
  rerender(<BuddyAvatar mood="greeting" paused />);
  expect(frame()).toBeUndefined();
  vi.advanceTimersByTime(3000);
  expect(frame()).toBeUndefined();
  rerender(<BuddyAvatar mood="surprise" />);

  expect(frame()).toBe('eyesUp');
  media.matches = false;
  act(() => { media.dispatchEvent(new Event('change')); });
  expect(frame()).toBeUndefined();
  media.matches = true;
  await act(async () => media.dispatchEvent(new Event('change')));
  expect(frame()).toBe('eyesUp');
  sheets.forEach((img, index) => expect(container.querySelectorAll('[data-frame] img')[index]).toBe(img));
  act(() => visibility(false));
  vi.advanceTimersByTime(10000);
  expect(frame()).toBeUndefined();
  Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
});

it.each(['edge', 'cards'] as const)('peeks, ducks, pops up and laughs at the %s without moving the hit area', async peek => {
  vi.useFakeTimers();
  let notify!: IntersectionObserverCallback;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe() {}
    disconnect() {}
  });
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => media);
  Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: () => Promise.resolve() });
  try {
    const { container, rerender } = render(<BuddyAvatar mood="greeting" peek={peek} />);
    const stage = container.querySelector<HTMLElement>('[data-peek]')!;
    const drawing = stage.firstElementChild as HTMLElement;
    const frame = () => stage.querySelector('[data-frame]')?.getAttribute('data-frame');
    const show = () => notify([{ isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry], {} as IntersectionObserver);
    await act(async () => show());
    expect(drawing.style.translate).toBe(peek === 'edge' ? '9% 53%' : '6% 19%');
    const frames: string[] = [];
    for (let t = 0; t < 3400; t += 20) {
      const current = frame();
      if (current && current !== frames.at(-1)) frames.push(current);
      if (current === 'peek') expect(drawing.style.translate).toContain(peek === 'edge' ? '-5%' : '-1%');
      vi.advanceTimersByTime(20);
    }
    expect(frames.join(' ')).toMatch(/eyesLeft side raised caught blink dip .*peek .*gasp .*laughPeak/);
    expect(drawing.style.translate).toBe('');
    expect(stage.style.translate).toBe('');
    await act(async () => notify([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    await act(async () => show());
    expect(drawing.style.translate).toBe(peek === 'edge' ? '9% 53%' : '6% 19%');
    rerender(<BuddyAvatar mood="greeting" peek={peek} paused />);
    expect(drawing.style.translate).toBe('');
    rerender(<BuddyAvatar mood="greeting" peek={peek} />);
    expect(drawing.style.translate).toBe('');
  } finally {
    Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
  }
});

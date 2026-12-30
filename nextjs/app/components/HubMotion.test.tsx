// @vitest-environment jsdom
import { useEffect } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';


vi.mock('@gsap/react', () => ({
  useGSAP: (callback: () => () => void) => useEffect(() => callback(), [callback]),
}));
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    set: vi.fn(),
    matchMedia: () => ({
      add: (_conditions: unknown, callback: (context: unknown) => void) =>
        callback({ conditions: { motion: true, desk: true } }),
      revert: vi.fn(),
    }),
  },
}));
import HubMotion from './HubMotion';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('preloads only nearby individual photos', async () => {
  document.body.innerHTML = '<section data-hub-magazine><img loading="lazy" src="/cover.webp"><img loading="lazy" src="/distant.webp"></section>';
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  const observed: Element[] = [];
  let notify!: IntersectionObserverCallback;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe(target: Element) { observed.push(target); }
    unobserve() {}
    disconnect() {}
  });
  render(<HubMotion />);
  const [near, distant] = document.querySelectorAll('img');
  expect(near.loading ?? near.getAttribute('loading')).toBe('lazy');
  expect(observed).toEqual([near, distant]);
  act(() => notify([{
    target: near,
    isIntersecting: true,
    intersectionRatio: 1,
    boundingClientRect: near.getBoundingClientRect(),
    intersectionRect: near.getBoundingClientRect(),
    rootBounds: null,
    time: 0,
  }], {} as IntersectionObserver));
  expect(near.loading).toBe('eager');
  expect(distant.loading ?? distant.getAttribute('loading')).toBe('lazy');
});

// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { armArticleMotion } from './articleMotion';

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;
let observed: { callback: Callback; targets: Element[] }[] = [];

class FakeObserver {
  targets: Element[] = [];
  constructor(public callback: Callback) {
    observed.push(this);
  }
  observe(el: Element) {
    this.targets.push(el);
  }
  disconnect() {}
  unobserve() {}
}

function article() {
  document.body.innerHTML = `
    <div data-page="news-article">
      <div data-article-content>
        <p>Einstieg</p>
        <h2 id="goldies">goldies</h2>
        <a data-motion="toss"><span data-motion-part="pack">Pack</span></a>
        <span><span data-testid="photo"></span><a data-testid="map-link">Zur Map</a></span>
      </div>
    </div>`;
  return document.querySelector<HTMLElement>('[data-page="news-article"]')!;
}

const entry = (target: Element, isIntersecting: boolean, top: number) => ({
  target,
  isIntersecting,
  boundingClientRect: { top } as DOMRect,
  rootBounds: { top: 0, bottom: 800 } as DOMRect,
});

const frames = () => new Promise((resolve) => setTimeout(resolve, 1200));

beforeEach(() => {
  observed = [];
  globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver;
  window.matchMedia = vi.fn(() => ({ matches: false }) as MediaQueryList);
});

afterEach(() => {
  document.documentElement.removeAttribute('data-article-intro');
});

describe('armArticleMotion', () => {
  it('stays still with reduced motion', () => {
    window.matchMedia = vi.fn(() => ({ matches: true }) as MediaQueryList);
    const root = article();
    armArticleMotion(root);
    expect(observed).toHaveLength(0);
    expect(root.querySelector('h2')!.style.visibility).toBe('');
  });

  it('keeps article headings, photos and map links visible and still', () => {
    const root = article();
    const cleanup = armArticleMotion(root);
    for (const el of root.querySelectorAll<HTMLElement>('h2, [data-testid="photo"], [data-testid="map-link"]')) {
      expect(el.style.transform).toBe('');
      expect(el.style.visibility).toBe('');
      expect(observed[0].targets).not.toContain(el);
    }
    cleanup();
  });

  it('plays once and ignores boundary crossings caused by its own transform', async () => {
    const root = article();
    const cleanup = armArticleMotion(root);
    const pack = root.querySelector<HTMLElement>('[data-motion-part="pack"]')!;
    const { callback } = observed[0];

    callback([entry(pack.closest('[data-motion="toss"]')!, false, 1400)]);
    expect(pack.style.transform).not.toBe('');

    callback([entry(pack.closest('[data-motion="toss"]')!, true, 600)]);
    callback([entry(pack.closest('[data-motion="toss"]')!, false, 1200)]);
    await frames();
    expect(pack.style.visibility).toBe('');
    expect(pack.style.transform).toBe('');

    callback([entry(pack.closest('[data-motion="toss"]')!, false, 1200)]);
    await frames();
    expect(pack.style.visibility).toBe('');

    cleanup();
    expect(pack.style.visibility).toBe('');
    expect(pack.style.transform).toBe('');
  });

  it('shows at once what the reader has already scrolled past', () => {
    const root = article();
    armArticleMotion(root);
    const pack = root.querySelector<HTMLElement>('[data-motion-part="pack"]')!;
    observed[0].callback([entry(pack.closest('[data-motion="toss"]')!, false, -900)]);
    expect(pack.style.visibility).toBe('');
  });

  // Die Vorschau der Desktop-App und Tabs im Hintergrund lassen keine
  // Animation laufen — dort darf nichts versteckt werden, sonst bliebe es
  // unsichtbar. Scharf wird erst, wenn der Tab sichtbar ist.
  it('hides nothing in a hidden tab and arms once it shows', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const root = article();
    const cleanup = armArticleMotion(root);
    const pack = root.querySelector<HTMLElement>('[data-motion-part="pack"]')!;
    expect(observed).toHaveLength(0);
    expect(pack.style.visibility).toBe('');

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(observed).toHaveLength(1);
    expect(pack.style.transform).not.toBe('');
    cleanup();
    visibility.mockRestore();
  });
});

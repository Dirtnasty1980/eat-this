// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { afterOpeningPaint } from './afterOpeningPaint';

describe('opening map work', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function pendingPaint() {
    vi.useFakeTimers();
    let notify: (list: PerformanceObserverEntryList) => void = () => {};
    vi.stubGlobal('PerformanceObserver', class {
      static supportedEntryTypes = ['paint'];
      constructor(callback: typeof notify) { notify = callback; }
      observe() {}
      disconnect() {}
    });
    vi.stubGlobal('performance', { getEntriesByName: () => [] });
    return () => notify({
      getEntries: () => [], getEntriesByType: () => [],
      getEntriesByName: () => [new PerformanceMark('first-contentful-paint')],
    });
  }

  it('starts on paint and only once', () => {
    const paint = pendingPaint();
    const start = vi.fn();
    afterOpeningPaint(start);
    expect(start).not.toHaveBeenCalled();
    paint();
    window.dispatchEvent(new Event('pointerdown'));
    vi.runAllTimers();
    expect(start).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledWith('ready');
  });

  it('gives input priority and cancels work when the map unmounts', () => {
    const paint = pendingPaint();
    const start = vi.fn();
    const abandoned = vi.fn();
    afterOpeningPaint(start);
    const cancel = afterOpeningPaint(abandoned);
    cancel();
    window.dispatchEvent(new Event('keydown'));
    paint();
    vi.runAllTimers();
    expect(start).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledWith('input');
    expect(abandoned).not.toHaveBeenCalled();
  });

  it('continues when the browser never delivers the paint entry', () => {
    pendingPaint();
    const start = vi.fn();
    afterOpeningPaint(start);
    vi.runAllTimers();
    expect(start).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledWith('timeout');
  });
});

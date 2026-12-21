// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { afterOpeningPaint } from '@/app/components/map/afterOpeningPaint';

vi.mock('@/app/components/map/afterOpeningPaint', () => ({ afterOpeningPaint: vi.fn() }));

const files = ['webpack-abc', 'map-shared.abc', 'map-controller.abc', 'map-page.abc']
  .map(name => 'static/chunks/' + name + '.js');
const loaded = () => [...document.head.querySelectorAll('script')].map(script => script.src.split('/_next/')[1]);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  document.documentElement.setAttribute('data-map-at-top', '');
  const entry = document.createElement('script');
  entry.src = 'https://example.test/_next/static/chunks/start-abc.js';
  vi.spyOn(document, 'currentScript', 'get').mockReturnValue(entry);
  vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('RUNTIME_FILES', files);
  vi.mocked(afterOpeningPaint).mockImplementation(callback => {
    callback('ready');
    return () => {};
  });
});

afterEach(() => {
  document.dispatchEvent(new Event('DOMContentLoaded'));
  document.documentElement.removeAttribute('data-map-at-top');
  document.head.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each(['pointerdown', 'keydown', 'DOMContentLoaded', 'timeout'])(
  'starts the smaller map scripts once on %s even if the stream or fonts stall',
  async event => {
    await import('@/scripts/start-client');
    expect(loaded()).toEqual(files.slice(0, 2));
    if (event === 'timeout') vi.advanceTimersByTime(700);
    else document.dispatchEvent(new Event(event));
    expect(loaded()).toEqual(files);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    vi.runAllTimers();
    expect(loaded()).toEqual(files);
  }
);

it('loads the whole runtime immediately after parsing', async () => {
  vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
  await import('@/scripts/start-client');
  expect(loaded()).toEqual(files);
});

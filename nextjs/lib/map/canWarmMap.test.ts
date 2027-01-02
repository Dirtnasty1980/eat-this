import { afterEach, expect, it, vi } from 'vitest';
import { canLoadStreets, canWarmMap, checkStreetSupport, limitMapPhotos, prepareStreetSupport, streetsUnsupported } from './canWarmMap';

afterEach(() => vi.unstubAllGlobals());

it.each([
  [undefined, true, true, false],
  [{ effectiveType: '4g', downlink: 8 }, true, true, false],
  [{ effectiveType: '4g', downlink: 1.6 }, true, true, true],
  [{ effectiveType: '3g' }, false, true, true],
  [{ effectiveType: '2g' }, false, false, true],
  [{ effectiveType: 'slow-2g' }, false, false, true],
  [{ saveData: true, downlink: 10 }, false, false, true],
] as const)('handles network hints %j on the home page and the map', (connection, warm, load, limit) => {
  vi.stubGlobal('navigator', { connection });
  expect(canWarmMap()).toBe(warm);
  expect(canLoadStreets()).toBe(load);
  expect(limitMapPhotos()).toBe(limit);
});

it('shares a successful WebGL probe and releases its context', () => {
  const loseContext = vi.fn();
  const getContext = vi.fn(() => ({ getExtension: () => ({ loseContext }) }));
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', { createElement: () => ({ getContext }) });
  expect(checkStreetSupport()).toBe(true);
  expect(checkStreetSupport()).toBe(true);
  expect(getContext).toHaveBeenCalledExactlyOnceWith('webgl2');
  expect(loseContext).toHaveBeenCalledOnce();
});

it('keeps street recovery available when a probe throws', () => {
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', { createElement: () => ({
    getContext() { throw new Error('inconclusive'); },
  }) });
  expect(checkStreetSupport()).toBe(true);
  expect(streetsUnsupported()).toBe(false);
});

it.each([true, false])('shares the warmup and uses only the DOM canvas for street support (%s)', async supported => {
  const terminate = vi.fn();
  const getContext = vi.fn(() => supported ? { getExtension: () => null } : null);
  const started = vi.fn();
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('document', { createElement: () => ({ getContext }) });
  vi.stubGlobal('Worker', class {
    terminate = terminate;
    onmessage?: (event: { data: boolean }) => void;
    constructor() {
      started();
      queueMicrotask(() => this.onmessage?.({ data: !supported }));
    }
  });
  const result = await Promise.all([prepareStreetSupport(), prepareStreetSupport()]);
  expect(result).toEqual([supported, supported]);
  expect(started).toHaveBeenCalledOnce();
  expect(terminate).toHaveBeenCalledOnce();
  expect(getContext).toHaveBeenCalledOnce();
  expect(window.mapGPUWarmup).toBeUndefined();
});

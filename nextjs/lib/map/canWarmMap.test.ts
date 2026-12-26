import { afterEach, expect, it, vi } from 'vitest';
import { canLoadStreets, canWarmMap, limitMapPhotos } from './canWarmMap';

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

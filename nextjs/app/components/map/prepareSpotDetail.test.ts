import { afterEach, expect, it, vi } from 'vitest';
import { preload } from 'react-dom';
import { prefetchRestaurantDetail } from '@/lib/map/useRestaurantDetail';
import type { MapRestaurant } from '@/lib/types';
import { warmSpotDetail } from './prepareSpotDetail';

vi.mock('react-dom', () => ({ preload: vi.fn() }));
vi.mock('./loadMapSheetDetail', () => ({ loadMapSheetDetail: vi.fn() }));
vi.mock('@/lib/map/useRestaurantDetail', () => ({ prefetchRestaurantDetail: vi.fn() }));

const spot = { slug: 'spot', photo: 'https://cdn.sanity.io/images/test/live/abc-800x500.jpg' } as MapRestaurant;
const press = { button: 0, isPrimary: true } as React.PointerEvent;

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('starts the detail and its responsive cover on the first press', () => {
  vi.stubGlobal('navigator', { onLine: true });
  warmSpotDetail(spot, press);
  expect(prefetchRestaurantDetail).toHaveBeenCalledWith('spot');
  expect(preload).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    as: 'image', imageSrcSet: expect.any(String), imageSizes: expect.any(String),
  }));
});

it('does not warm a second touch or a data-saving connection', () => {
  vi.stubGlobal('navigator', { onLine: true });
  warmSpotDetail(spot, { ...press, isPrimary: false });
  vi.stubGlobal('navigator', { onLine: true, connection: { saveData: true } });
  warmSpotDetail(spot, press);
  expect(prefetchRestaurantDetail).not.toHaveBeenCalled();
  expect(preload).not.toHaveBeenCalled();
});

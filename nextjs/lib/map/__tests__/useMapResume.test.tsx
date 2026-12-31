// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { MapRestaurant } from '@/lib/types';
import { MAP_FILTER_DEFAULTS } from '../mapFilterParams';
import { useMapResume } from '../useMapResume';

function options(): Parameters<typeof useMapResume>[0] {
  return {
    active: true, list: true, restaurants: [{ _id: 'one' } as MapRestaurant],
    filters: { ...MAP_FILTER_DEFAULTS, search: 'Cafe' },
    port: { current: document.createElement('div') },
    departureTop: { current: 0 },
    manual: { current: null }, overview: { current: null },
    interacted: { current: false }, follows: { current: false },
    area: null, setArea: vi.fn(), setCenter: vi.fn(),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  history.replaceState(null, '', '/map');
});

it('does not store an automatic location camera or its visible results', () => {
  history.replaceState(null, '', '/map');
  const state = options();
  state.overview.current = { latitude: 52.574321, longitude: 13.354321, zoom: 14, padding: { top: 0, bottom: 0, left: 0, right: 0 }, viewportHeight: 700 };
  state.visible = new Set(['nearby']);
  renderHook(() => useMapResume(state)).unmount();
  const saved = JSON.parse(sessionStorage.getItem('eat-this:map:1:/map')!);
  expect(saved.camera).toBeNull();
  expect(saved.visible).toBeUndefined();
  expect(saved.query).toBe('q=Cafe');
});

it('restores a manually chosen view only when the link is unfiltered', () => {
  history.replaceState(null, '', '/map');
  const state = options();
  state.area = new Set(['one']);
  state.manual.current = { latitude: 52.53, longitude: 13.42, zoom: 12, padding: { top: 0, bottom: 0, left: 0, right: 0 }, viewportHeight: 700 };
  renderHook(() => useMapResume(state)).unmount();
  const target = options();
  const returned = renderHook(() => useMapResume(target));
  expect(target.overview.current).toEqual(state.manual.current);
  expect(target.setArea).toHaveBeenCalledWith(state.area);
  expect(location.search).toBe('?q=Cafe');
  returned.unmount();
  history.replaceState(null, '', '/map?cat=dinner');
  const linked = options();
  renderHook(() => useMapResume(linked)).unmount();
  expect(linked.overview.current).toBeNull();
  expect(location.search).toBe('?cat=dinner');
});

it('captures a final scroll even when pagehide arrives before the scroll event', () => {
  history.replaceState(null, '', '/map');
  const state = options();
  const list = state.port.current!;
  document.body.append(list);
  const view = renderHook(() => useMapResume(state));
  list.scrollTop = 490;
  window.dispatchEvent(new Event('pagehide'));
  const saved = JSON.parse(sessionStorage.getItem('eat-this:map:1:/map')!);
  expect(saved.top).toBe(490);
  view.unmount();
  list.remove();
});

it('keeps working when storage is denied', () => {
  const deny = () => { throw new DOMException('Denied'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(deny);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(deny);
  const state = options();
  renderHook(() => useMapResume(state)).unmount();
  expect(state.setCenter).not.toHaveBeenCalled();
});

it('only resumes a filtered magazine visit on its own history entry and waits for the list', () => {
  history.replaceState({ __scrollKey: '17' }, '', '/map?q=Cafe');
  const state = options();
  state.manual.current = { latitude: 52.53, longitude: 13.42, zoom: 12, padding: { top: 0, bottom: 0, left: 0, right: 0 }, viewportHeight: 700 };
  const original = renderHook(() => useMapResume(state));
  // The list unmounts before its last scroll event reaches the listener.
  state.departureTop.current = 470;
  history.replaceState({ __scrollKey: '18' }, '', '/map?q=Cafe&r=one');
  state.list = false;
  original.rerender();
  const link = document.createElement('a');
  link.href = '/news/cafe';
  document.body.append(link);
  link.onclick = e => e.preventDefault();
  link.click();
  link.remove();
  history.replaceState({ __scrollKey: '19' }, '', '/news/cafe');
  original.unmount();
  history.replaceState({ __scrollKey: '18' }, '', '/map?q=Cafe&r=one');
  const stateBack = { ...options(), run: vi.fn() };
  stateBack.restaurants[0].slug = 'one';
  const back = renderHook(() => useMapResume(stateBack));
  expect(back.result.current.resumeTop).toBe(0);
  stateBack.list = false;
  back.rerender();
  expect(back.result.current.magazineReturn).toBe(true);
  expect(stateBack.overview.current).toBeNull();
  stateBack.list = true;
  back.rerender();
  expect(back.result.current.resumeTop).toBe(470);
  expect(stateBack.run).toHaveBeenCalledOnce();
  expect(stateBack.overview.current).toEqual(state.manual.current);
  back.unmount();
  history.replaceState({ __scrollKey: '21' }, '', '/map?q=Cafe&r=one');
  const direct = renderHook(() => useMapResume({ ...options(), list: false }));
  expect(direct.result.current.magazineReturn).toBe(false);
  direct.unmount();
});

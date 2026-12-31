// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { MapRestaurant } from '@/lib/types';
import { useDetailMap } from '@/lib/map/useDetailMap';

beforeAll(() => {
  vi.useFakeTimers();
  vi.stubGlobal('LEAFLET_CSS', '.leaflet-pane { position: absolute; }');
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mountOverview(reducedMotion = false, spots: MapRestaurant[] = []) {
  // Leaflet captures requestAnimationFrame when the module loads.
  const { default: MapOverview } = await import('./MapOverview');
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  const mapRef = { current: null };
  const onUserMoveStart = vi.fn();
  const onMoveEnd = vi.fn();
  function Overview({ ids }: { ids?: Set<string> }) {
    return <MapOverview detailMap={useDetailMap(mapRef)} mapRef={mapRef}
      getInitialCamera={() => null} displayedRestaurants={spots} selectedRestaurant={null}
      favoriteIds={ids} savedLabel="Gespeichert"
      location={null} focusedRestaurantId={null} locale="de" fallback={false}
      zoomGroupRef={{ current: null }} onUserMoveStart={onUserMoveStart}
      onTilesReady={vi.fn()} onMapClick={vi.fn()} onMoveEnd={onMoveEnd} onRestaurantClick={vi.fn()} />;
  }
  const view = render(<Overview />);
  const favorites = (ids: string[]) => view.rerender(<Overview ids={new Set(ids)} />);
  return { host: view.getByRole('region'), unmount: view.unmount, onUserMoveStart, onMoveEnd, favorites };
}

it('refreshes the heart on an existing overview pin without changing its identity', async () => {
  const hit = document.elementFromPoint;
  document.elementFromPoint = () => document.querySelector('[data-spot-pin]');
  const size = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(640);
  const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
  try {
    const { host, favorites, unmount } = await mountOverview(false, [{
      _id: 'one', name: 'Cafe', lat: 52.52, lng: 13.405, mustEatCount: 1, slug: 'cafe', _createdAt: '',
    }]);
    const pin = host.querySelector('[data-spot-pin="one"]');
    expect(pin?.getAttribute('aria-label')).toBe('Cafe');
    favorites(['one']);
    expect(pin?.querySelector('[data-pin-heart]')).toBeTruthy();
    expect(pin?.getAttribute('aria-label')).toBe('Cafe, Gespeichert');
    favorites([]);
    expect(pin?.querySelector('[data-pin-heart]')).toBeNull();
    expect(pin?.getAttribute('aria-label')).toBe('Cafe');
    unmount();
  } finally {
    document.elementFromPoint = hit;
    size.mockRestore();
    width.mockRestore();
  }
});

const pinch = (distance: number) => ({
  touches: [{ clientX: 20, clientY: 40 }, { clientX: 20 + distance, clientY: 40 }],
});

it('ignores a two-finger gesture continued on the document after leaving the overview', async () => {
  const { host, unmount, onUserMoveStart } = await mountOverview();
  fireEvent.touchStart(host, pinch(60));
  unmount();
  fireEvent.touchMove(document, pinch(80));
  fireEvent.touchMove(document, pinch(90));
  fireEvent.touchMove(document, pinch(100));
  vi.advanceTimersByTime(32);
  fireEvent.touchEnd(document);
  expect(onUserMoveStart).not.toHaveBeenCalled();
});

it('cancels the queued pinch frame when the overview unmounts mid-zoom', async () => {
  const { host, unmount, onUserMoveStart } = await mountOverview();
  fireEvent.touchStart(host, pinch(60));
  fireEvent.touchMove(document, pinch(80));
  expect(onUserMoveStart).toHaveBeenCalledOnce();
  unmount();
  vi.advanceTimersByTime(32);
  fireEvent.touchEnd(document);
});

it('cancels a debounced wheel zoom on unmount', async () => {
  const { host, unmount } = await mountOverview();
  fireEvent.wheel(host, { deltaY: -120, clientX: 20, clientY: 20 });
  unmount();
  vi.advanceTimersByTime(300);
});

it('does not finish a zoom transition against a removed map pane', async () => {
  const { host, unmount } = await mountOverview();
  fireEvent.touchStart(host, pinch(60));
  fireEvent.touchMove(document, pinch(80));
  fireEvent.touchEnd(document);
  unmount();
  vi.advanceTimersByTime(300);
});

it.each([false, true])('zooms a new overview after an interrupted pinch (reduced motion: %s)', async (reducedMotion) => {
  const previous = await mountOverview(reducedMotion);
  fireEvent.touchStart(previous.host, pinch(60));
  previous.unmount();

  const current = await mountOverview(reducedMotion);
  fireEvent.touchStart(current.host, pinch(60));
  fireEvent.touchMove(document, pinch(120));
  fireEvent.touchEnd(document);
  vi.advanceTimersByTime(300);
  expect(current.onMoveEnd.mock.calls[0][0].viewState.zoom).toBeGreaterThan(12);
  expect(current.onMoveEnd).toHaveBeenCalledOnce();
  expect(previous.onUserMoveStart).not.toHaveBeenCalled();
  current.unmount();
});

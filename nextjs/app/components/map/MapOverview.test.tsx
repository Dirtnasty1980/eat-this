// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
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

async function mountOverview(reducedMotion = false) {
  // Leaflet captures requestAnimationFrame when the module loads.
  const { default: MapOverview } = await import('./MapOverview');
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  const mapRef = { current: null };
  const onUserMoveStart = vi.fn();
  const onMoveEnd = vi.fn();
  function Overview() {
    return <MapOverview detailMap={useDetailMap(mapRef)} mapRef={mapRef}
      getInitialCamera={() => null} displayedRestaurants={[]} selectedRestaurant={null}
      location={null} focusedRestaurantId={null} locale="de" fallback={false}
      zoomGroupRef={{ current: null }} onUserMoveStart={onUserMoveStart}
      onTilesReady={vi.fn()} onMapClick={vi.fn()} onMoveEnd={onMoveEnd} onRestaurantClick={vi.fn()} />;
  }
  const view = render(<Overview />);
  return { host: view.getByRole('region'), unmount: view.unmount, onUserMoveStart, onMoveEnd };
}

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

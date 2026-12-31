// @vitest-environment jsdom
import { useEffect } from 'react';
import type { MapRef } from 'react-map-gl/maplibre';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MapRestaurant } from '@/lib/types';

const preloadDetail = vi.hoisted(() => vi.fn());
vi.mock('./loadMapSheetDetail', () => ({ loadMapSheetDetail: preloadDetail }));

const startup = vi.hoisted(() => ({ autoPaint: true, ready: () => {}, firstPaint: () => {}, mounted: [] as string[] }));

// Stand-in for the maplibre surface: each Marker becomes a plain element so
// the assertions below are about what MapCanvasLayer renders and in which
// order, not about maplibre itself.
vi.mock('react-map-gl/maplibre', () => ({
  Marker: ({ children, className }: { children: React.ReactNode; className?: string }) => {
    useEffect(() => {
      for (const pin of document.querySelectorAll('[data-spot-pin]')) {
        startup.mounted.push(pin.getAttribute('aria-label')!);
      }
    });
    return <div data-marker className={className}>{children}</div>;
  },
}));
// Reports first paint immediately, the way a healthy basemap does — otherwise
// every case here would sit out the 2.5s "CDN never reported" fallback.
vi.mock('./MapCanvas', () => {
  function MapCanvasStub({
    children,
    onFirstPaint,
    onReady,
  }: {
    children: React.ReactNode;
    onFirstPaint: () => void;
    onReady: () => void;
  }) {
    startup.firstPaint = onFirstPaint;
    startup.ready = onReady;
    useEffect(() => { if (startup.autoPaint) onFirstPaint(); }, [onFirstPaint]);
    return <div data-canvas>{children}</div>;
  }
  return { default: MapCanvasStub };
});
vi.mock('./UserLocationMarker', () => ({ default: () => <div data-user-marker /> }));
/* Die Bahnhofs-Ebene wird im Canvas gezeichnet, nicht im DOM — hier steht sie
   nur im Weg, weil sie MapLibre-Kontext braucht, den der Stub oben nicht hat. */
vi.mock('./TransitLayer', () => ({ default: () => null }));

import MapCanvasLayer from './MapCanvasLayer';

function spot(id: string, over: Partial<MapRestaurant> = {}): MapRestaurant {
  return {
    _id: id,
    _createdAt: '2026-01-01T00:00:00Z',
    name: id,
    slug: id,
    isClosed: false,
    lat: 52.52,
    lng: 13.405,
    mustEatCount: 0,
    ...over,
  } as MapRestaurant;
}

/* Distinct coordinates, to match how the cases read; every spot is its own
   marker regardless. */
function spread(...ids: string[]): MapRestaurant[] {
  return ids.map((id, i) => spot(id, { lat: 52.42 + i * 0.03, lng: 13.31 + i * 0.03 }));
}

function layer(
  spots: MapRestaurant[],
  selected: MapRestaurant | null = null,
  focusedRestaurantId: string | null = selected?._id ?? null,
  behindOverview = false,
  favoriteIds?: Set<string>
) {
  return (
    <MapCanvasLayer
      behindOverview={behindOverview}
      favoriteIds={favoriteIds}
      savedLabel="Gespeichert"
      mapRef={{ current: null }}
      getInitialCamera={() => null}
      onMapClick={vi.fn()}
      onMoveEnd={vi.fn()}
      displayedRestaurants={spots}
      selectedRestaurant={selected}
      onRestaurantClick={vi.fn()}
      focusedRestaurantId={focusedRestaurantId}
      location={null}
    />
  );
}

it('updates hearts independently of selection and removes them when unsaved', () => {
  const spots = spread('A', 'B');
  const { container, rerender } = render(layer(spots, null, null, false, new Set(['B'])));
  const hearts = () => container.querySelectorAll('[data-pin-heart]');
  expect(hearts()).toHaveLength(1);
  expect(hearts()[0].closest('[data-spot-pin]')?.getAttribute('data-spot-pin')).toBe('B');
  rerender(layer(spots, spots[1], 'B', false, new Set(['B'])));
  expect(hearts()).toHaveLength(1);
  rerender(layer(spots, spots[1], 'B', false, new Set()));
  expect(hearts()).toHaveLength(0);
});

it('mounts the last batch of a wide overview before handing over to streets', () => {
  const spots = Array.from({ length: 83 }, (_, i) => spot(String(i)));
  const { container } = render(layer(spots, null, null, true));
  expect(container.querySelectorAll('[data-spot-pin]').length).toBeLessThan(spots.length);
  act(() => startup.ready());
  expect(container.querySelectorAll('[data-spot-pin]')).toHaveLength(spots.length);
});

/* A map ref whose bounds cover Berlin-Mitte only, so the culling window can be
   exercised. `moveend` is registered but never fired — the initial read is
   what the assertions below depend on. */
function mapRefWithBounds(west: number, south: number, east: number, north: number) {
  const map = {
    getBounds: () => ({
      getWest: () => west,
      getSouth: () => south,
      getEast: () => east,
      getNorth: () => north,
    }),
    project: ([x, y]: number[]) => ({ x, y }),
    getPitch: () => 0,
    getBearing: () => 0,
    getZoom: () => 12,
    getContainer: () => document.createElement('div'),
    on: vi.fn<(type: string, handler: () => void) => void>(),
    off: () => {},
  };
  return { current: { getMap: () => map } };
}

function layerWithRef(spots: MapRestaurant[], ref: { current: unknown }) {
  return (
    <MapCanvasLayer
      mapRef={ref as { current: MapRef | null }}
      getInitialCamera={() => null}
      onMapClick={vi.fn()}
      onMoveEnd={vi.fn()}
      displayedRestaurants={spots}
      selectedRestaurant={null}
      onRestaurantClick={vi.fn()}
      focusedRestaurantId={null}
      location={null}
    />
  );
}

describe('MapCanvasLayer viewport culling', () => {
  /* Every spot is its own marker; only what lies near the viewport gets a DOM
     node, or one node per spot would land on every page view. */
  const nearby = () => spot('nearby', { lat: 52.52, lng: 13.405 });
  const faraway = () => spot('faraway', { lat: 52.9, lng: 14.9 });

  it('never mounts offscreen markers while the lazy map reports its first frame', () => {
    preloadDetail.mockClear();
    startup.autoPaint = false;
    startup.mounted = [];
    const ref = { current: null } as { current: unknown };
    try {
      render(layerWithRef([nearby(), faraway()], ref));
      expect(preloadDetail).not.toHaveBeenCalled();
      act(() => {
        ref.current = mapRefWithBounds(13.3, 52.45, 13.5, 52.58).current;
        startup.firstPaint();
      });
      expect(preloadDetail).not.toHaveBeenCalled();
      const pin = screen.getByRole('button', { name: 'nearby' });
      fireEvent.pointerEnter(pin);
      fireEvent.focus(pin);
      fireEvent.pointerDown(pin);
      expect(preloadDetail).toHaveBeenCalledTimes(3);
      expect(startup.mounted).toContain('nearby');
      expect(startup.mounted).not.toContain('faraway');
    } finally {
      startup.autoPaint = true;
    }
  });

  it('skips spots outside the padded viewport', async () => {
    render(layerWithRef([nearby(), faraway()], mapRefWithBounds(13.3, 52.45, 13.5, 52.58)));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(screen.getByLabelText('nearby')).toBeTruthy();
    expect(screen.queryByLabelText('faraway')).toBeNull();
  });

  it('keeps a spot just outside the edge, because the window is padded', async () => {
    // 0.6 of the span on each side: a 0.2° wide window reaches 0.12° further.
    const justOutside = spot('just-outside', { lat: 52.52, lng: 13.58 });
    render(layerWithRef([justOutside], mapRefWithBounds(13.3, 52.45, 13.5, 52.58)));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(screen.getByLabelText('just-outside')).toBeTruthy();
  });

  it('renders everything when the map has not reported bounds yet', async () => {
    render(layer([nearby(), faraway()]));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});

describe('MapCanvasLayer draws every spot on its own', () => {
  it('mounts a small first batch in a dense viewport and then all remaining pins', async () => {
    const spots = Array.from({ length: 65 }, (_, i) => spot('dense-' + i));
    const { container } = render(layer(spots));
    const count = () => container.querySelectorAll('[data-spot-pin]').length;
    expect(count()).toBeGreaterThan(0);
    expect(count()).toBeLessThanOrEqual(20);
    await waitFor(() => expect(count()).toBe(spots.length));
    expect(container.querySelectorAll('[data-spot-pin][tabindex="0"]')).toHaveLength(1);
  });

  /* Markers are not grouped by pixel radius: a grouped pin hides which spot is
     underneath, and "hungry, standing here" wants to see and tap the actual
     spots. The assertions below guard against grouping coming back by accident. */

  it('gives each pin its own marker even at one coordinate', async () => {
    render(layer([spot('spot-1'), spot('spot-2'), spot('spot-3')]));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(screen.getByLabelText('spot-1')).toBeTruthy();
    expect(screen.getByLabelText('spot-2')).toBeTruthy();
    expect(screen.getByLabelText('spot-3')).toBeTruthy();
  });

  it('draws the open spot once, not twice', async () => {
    // It is filtered out of its list and re-added last so it paints on top.
    const target = spot('spot-2');
    render(layer([spot('spot-1'), target, spot('spot-3')], target));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(screen.getAllByLabelText('spot-2')).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('still gives a deep-linked spot a pin when it is outside the set', async () => {
    const target = spot('deep-linked');
    render(layer([spot('spot-1')], target));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(screen.getByLabelText('deep-linked')).toBeTruthy();
  });
});

/* Steht eine Detailansicht offen, steht ihr Spot groß über den anderen —
   sonst verschwindet er zwischen 400 gleich großen Pins, und genau darin
   sollte man sich umsehen können. Alle anderen bleiben in Listengröße. */
describe('MapCanvasLayer raises the focused spot', () => {
  const active = () => document.querySelectorAll('[aria-pressed="true"]');

  it('leaves every pin in list size while no detail is open', async () => {
    render(layer(spread('spot-1', 'spot-2', 'spot-3')));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(active()).toHaveLength(0);
  });

  it('raises the open spot and paints it last', async () => {
    const target = spot('spot-2');
    render(layer([spot('spot-1'), target, spot('spot-3'), spot('spot-4')], target));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(active()).toHaveLength(1);
    expect(screen.getByLabelText('spot-2').className).toMatch(/pinLogoActive/);
    expect(screen.getAllByRole('button').at(-1)).toBe(screen.getByLabelText('spot-2'));
  });

  /* Ein offenes Must Eat setzt `selectedRestaurant` auf null (siehe
     handleMustEatClick), gehört aber zu einem Spot — auf der Karte ist das
     derselbe Punkt, und der steht genauso hervorgehoben. */
  it('raises the must-eat spot when nothing is selected', async () => {
    render(layer(spread('spot-1', 'spot-2', 'spot-3'), null, 'spot-2'));
    await waitFor(() => expect(screen.getAllByRole('button')).not.toHaveLength(0));

    expect(active()).toHaveLength(1);
    expect(screen.getAllByLabelText('spot-2')).toHaveLength(1);
    expect(screen.getByLabelText('spot-2').className).toMatch(/pinLogoActive/);
  });
});

it('keeps one tab stop and walks the pins with arrow keys', async () => {
  render(<div data-map-canvas="">{layer(spread('nearby', 'faraway'))}</div>);
  const first = await screen.findByLabelText('nearby');
  const last = screen.getByLabelText('faraway');
  expect(first.tabIndex).toBe(0);
  expect(last.tabIndex).toBe(-1);
  for (const [i, pin] of [first, last].entries()) {
    vi.spyOn(pin.querySelector('img')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(i * 52, 50, 25, 30));
  }
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => document.activeElement === first ? last : first });
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(last);
  fireEvent.keyDown(last, { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(first);
  Reflect.deleteProperty(document, 'elementFromPoint');
});

it('moves one plane during flat pans and zooms and reprojects on rotation or tilt', () => {
  const ref = mapRefWithBounds(13, 52, 14, 53);
  const map = ref.current.getMap();
  const project = vi.spyOn(map, 'project');
  render(layerWithRef(spread('a', 'b'), ref));
  const move = map.on.mock.calls.find(([type]) => type === 'move')![1];
  expect(project).toHaveBeenCalled();
  project.mockClear();
  move();
  move();
  expect(project).not.toHaveBeenCalled();
  Object.assign(map, { getZoom: () => 13 });
  move();
  expect(project).not.toHaveBeenCalled();
  expect(document.querySelector<HTMLElement>('[data-pin-pane]')?.style.getPropertyValue('--pin-distance')).toBe('2');
  for (const change of [{ getBearing: () => 45 }, { getPitch: () => 30 }, {}, { getPitch: () => 0 }]) {
    Object.assign(map, change);
    move();
    expect(project).toHaveBeenCalled();
    project.mockClear();
  }
  move();
  expect(project).not.toHaveBeenCalled();
});

it('reuses projected pins after zoom and only positions additions at the current scale', () => {
  const ref = mapRefWithBounds(13, 52, 14, 53);
  const map = ref.current.getMap();
  const project = vi.spyOn(map, 'project');
  const spots = spread('a', 'b', 'c');
  const { rerender } = render(layerWithRef(spots.slice(0, 2), ref));
  const move = map.on.mock.calls.find(([type]) => type === 'move')![1];
  Object.assign(map, { getZoom: () => 13 });
  move();
  project.mockClear();
  rerender(layerWithRef(spots.slice(0, 2), ref));
  expect(project).not.toHaveBeenCalled();
  rerender(layerWithRef(spots, ref));
  expect(project.mock.calls.map(([position]) => position)).toEqual([
    [spots[0].lng, spots[0].lat], [spots[2].lng, spots[2].lat],
  ]);
  expect(document.querySelector<HTMLElement>('[data-pin-pane]')?.style.getPropertyValue('--pin-distance')).toBe('2');
});

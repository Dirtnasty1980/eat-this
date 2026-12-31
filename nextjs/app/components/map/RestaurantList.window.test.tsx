// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./loadMapSheetDetail', () => ({ loadMapSheetDetail: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/i18n', () => ({ useTranslation: () => ({ lang: 'de', t: (key: string) => key }) }));
vi.mock('@/lib/map', async () => ({
  abbreviateBezirk: (value: string | null) => value,
  getOpenStatus: () => null,
  resolvePeek: (await import('@/lib/map/mustEatPeek')).resolvePeek,
}));
vi.mock('@/lib/sanityImageLoader', () => ({ default: ({ src }: { src: string }) => src }));
vi.mock('@/lib/map/useRestaurantDetail', () => ({
  prefetchRestaurantDetail: vi.fn(),
  useCachedRestaurantDetail: vi.fn(() => null),
}));

import RestaurantList from './RestaurantList';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import { prefetchRestaurantDetail, useCachedRestaurantDetail } from '@/lib/map/useRestaurantDetail';
import type { MapRestaurant } from '@/lib/types';

// jsdom hat keinen IntersectionObserver — den Callback festhalten, damit der
// Test den Sentinel von Hand ins Bild schieben kann.
type IoCallback = (entries: Array<Partial<IntersectionObserverEntry>>) => void;
let ioCallbacks: IoCallback[] = [];
let ioOptions: Array<IntersectionObserverInit | undefined> = [];
let phone = false;
let observed: IoCallback[] = [];

beforeEach(() => {
  ioCallbacks = [];
  observed = [];
  ioOptions = [];
  phone = false;
  vi.stubGlobal('matchMedia', () => ({ matches: phone }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private cb: IoCallback, options?: IntersectionObserverInit) {
        ioCallbacks.push(cb);
        ioOptions.push(options);
      }
      observe() { observed.push(this.cb); }
      disconnect() {}
    }
  );
});

afterEach(() => {
  cleanup();
  vi.mocked(prefetchRestaurantDetail).mockClear();
  vi.mocked(loadMapSheetDetail).mockClear();
  vi.unstubAllGlobals();
  vi.mocked(useCachedRestaurantDetail).mockImplementation(() => null);
});

function spots(n: number): MapRestaurant[] {
  return Array.from({ length: n }, (_, i) => ({
    _id: `r-${i}`,
    slug: `r-${i}`,
    name: `Spot ${i}`,
    lat: 52.5,
    lng: 13.4,
    categories: [],
    mustEatCount: 0,
  })) as unknown as MapRestaurant[];
}

function list(props: Partial<React.ComponentProps<typeof RestaurantList>> = {}) {
  return (
    <RestaurantList
      restaurants={spots(40)}
      selectedId={null}
      onSelect={vi.fn()}
      primaryMustEats={new Map()}
      unlockedIds={new Set()}
      revealedMustEatIds={new Set()}
      userLocation={null}
      visibleRows={12}
      onNeedMoreRows={vi.fn()}
      {...props}
    />
  );
}

const rows = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

describe('RestaurantList spot details', () => {
  it('keeps the heart available next to the photo notice', () => {
    const restaurants = spots(1);
    const onToggleFavorite = vi.fn();
    const onSelect = vi.fn();
    const { container } = render(list({ restaurants, onToggleFavorite, onSelect }));
    expect(container.querySelector('[data-photo-notice]')?.textContent).toBe('map.photosSoon');
    expect(container.querySelector('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Spot herzen/ }));
    expect(onToggleFavorite).toHaveBeenCalledWith(restaurants[0]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('labels the preview without exposing a covered dish and keeps the spot as one button', () => {
    const [spot] = spots(1);
    const card = { _id: 'm', restaurant: spot, image: '/dish.webp', dish: 'Ramen' };
    const props = {
      restaurants: [{ ...spot, district: 'Mitte', priceRange: { min: 10, max: 20 } }],
      primaryMustEats: new Map([[spot._id, card]]),
    };
    const { rerender, container } = render(list(props));
    expect(screen.getByRole('button', {
      name: /^Spot 0 Mitte 10\s–\s20\s€ mustEats\.covered$/,
    })).toBeTruthy();
    expect(container.querySelector('img')?.src).toContain('/card-back-sm.webp');
    expect(container.innerHTML).not.toContain('dish.webp');
    expect(screen.queryByText('Ramen')).toBeNull();
    expect(screen.queryByText('mustEats.covered')).toBeNull();

    rerender(list({ ...props, revealedMustEatIds: new Set(['m']) }));
    expect(screen.getByRole('button', { name: /mustEats\.revealed$/ })).toBeTruthy();
    expect(container.querySelector('img')?.src).toContain('/dish.webp');
    expect(screen.queryByText('mustEats.revealed')).toBeNull();

    rerender(list({ restaurants: [spot] }));
    expect(screen.queryByText('Must Eat.')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('RestaurantList windowing', () => {
  it('renders only the requested rows, not the whole filtered list', () => {
    render(list());

    const names = rows();
    expect(names).toHaveLength(12);
    expect(names[0]).toBe('Spot 0');
    expect(names.at(-1)).toBe('Spot 11');
  });

  // Ein von der Karte angetippter Spot muss als aktive Zeile existieren, auch
  // wenn er weit unter der aktuellen Grenze liegt.
  it('stretches the window to cover a selection below it', () => {
    render(list({ selectedId: 'r-30' }));

    const names = rows();
    expect(names).toHaveLength(31);
    expect(names.at(-1)).toBe('Spot 30');
  });

  it('asks for more rows once the sentinel comes into view', () => {
    const onNeedMoreRows = vi.fn();
    render(list({ onNeedMoreRows }));

    expect(onNeedMoreRows).not.toHaveBeenCalled();
    ioCallbacks.forEach((cb) => cb([{ isIntersecting: true }]));
    expect(onNeedMoreRows).toHaveBeenCalled();
  });

  it('drops the sentinel once everything is rendered', () => {
    const onNeedMoreRows = vi.fn();
    const { container } = render(list({ restaurants: spots(8), onNeedMoreRows }));

    expect(rows()).toHaveLength(8);
    // Ohne Rest gibt es nichts nachzuladen: kein Sentinel, keine Anfrage.
    ioCallbacks.forEach((cb) => cb([{ isIntersecting: true }]));
    expect(onNeedMoreRows).not.toHaveBeenCalled();
    expect(container.querySelector('[class*=moreSentinel]')).toBeNull();
  });

  it('renders no more than the budget, whatever the catalogue size', () => {
    render(list({ restaurants: spots(25), visibleRows: 12 }));

    expect(rows()).toHaveLength(12);
    expect(rows().at(-1)).toBe('Spot 11');
  });
});

describe('RestaurantList card photos', () => {
  const photoSpots = () =>
    spots(3).map((s, i) => ({ ...s, photo: `photo-${i}` })) as unknown as MapRestaurant[];
  const photos = (container: HTMLElement) =>
    [...container.querySelectorAll('[class*=rcardImg] img')] as HTMLImageElement[];

  it('warms nearby gallery data but waits for intent before downloading the detail UI', async () => {
    const { container } = render(list({ restaurants: photoSpots() }));
    expect(loadMapSheetDetail).not.toHaveBeenCalled();
    expect(photos(container)[0].getAttribute('loading')).toBe('eager');

    const { act } = await import('@testing-library/react');
    act(() => observed.forEach((cb) => cb([{ isIntersecting: true }])));
    expect(prefetchRestaurantDetail).toHaveBeenCalledWith('r-0');
    expect(loadMapSheetDetail).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getAllByRole('button')[0]);
    expect(loadMapSheetDetail).toHaveBeenCalledOnce();
    expect(photos(container).every((img) => img.getAttribute('loading') === 'eager')).toBe(true);
  });

  it('loads the first photo at once and leaves the others lazy until they come near', () => {
    const { container } = render(list({ restaurants: photoSpots() }));

    expect(photos(container).map((img) => img.getAttribute('loading'))).toEqual(['eager', 'lazy', 'lazy']);
  });

  it('reserves bandwidth for the phone map until the list scrolls', () => {
    phone = true;
    const { container } = render(list({ restaurants: photoSpots() }));
    const [first, second] = photos(container);
    expect(first.getAttribute('src')).toContain('photo-0');
    expect(second.getAttribute('src')).toMatch(/^data:image/);
    expect(second.closest('picture')?.querySelector('source')?.media).toBe('(min-width: 1024px)');
    const longLead = () => ioOptions.filter(o => o?.rootMargin === '3200px 0px');
    expect(longLead()).toHaveLength(0);
    expect(ioOptions.some(o => o?.rootMargin === '320px 0px')).toBe(true);
    fireEvent.scroll(window);
    expect(longLead()).toHaveLength(3);
  });

  it('expands the phone row window on first scroll together with the photo lead', () => {
    phone = true;
    render(list({ visibleRows: 6 }));
    const lastMargin = () => ioOptions.at(-1)?.rootMargin;
    expect(lastMargin()).toBe('320px 0px');
    fireEvent.scroll(window);
    expect(lastMargin()).toBe('3200px 0px');
  });

  it('keeps the full lead when returning to a row deep in the list', () => {
    phone = true;
    render(list({ selectedId: 'r-30' }));
    expect(ioOptions.some(o => o?.rootMargin === '320px 0px')).toBe(false);
    expect(ioOptions.some(o => o?.rootMargin === '3200px 0px')).toBe(true);
  });

  it('starts fetching a photo well before its card reaches the screen', async () => {
    const { container } = render(list({ restaurants: photoSpots() }));

    /* Native lazy-loading waits until a card is almost in view, in Safari
       especially close, so photos would pop in late. The card's own observer
       reaches much further ahead and flips it to eager. */
    const lead = ioOptions.filter((o) => o?.rootMargin?.startsWith('3200px'));
    expect(lead.length).toBeGreaterThanOrEqual(2);

    const { act } = await import('@testing-library/react');
    act(() => ioCallbacks.forEach((cb) => cb([{ isIntersecting: true }])));
    expect(photos(container).map((img) => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'eager']);
  });

  /* Scrolled to the bottom of ~230 spots, cards that all keep their decoded
     photos make Safari kill the page on the iPhone. */
  it('lets go of the photos of a card far behind on the phone, and fetches them back', async () => {
    phone = true;
    const { container } = render(list({ restaurants: photoSpots() }));
    const { act } = await import('@testing-library/react');

    act(() => ioCallbacks.forEach((cb) => cb([{ isIntersecting: false }])));
    expect(photos(container)).toHaveLength(0);
    // Die Karte bleibt, wie sie war — nur ohne Foto.
    expect(container.querySelectorAll('[class*=rcardPhoto]').length).toBeGreaterThan(0);
    expect(rows()).toHaveLength(3);

    act(() => ioCallbacks.forEach((cb) => cb([{ isIntersecting: true }])));
    expect(photos(container).map((img) => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'eager']);
  });

  it('keeps them on tablet and desktop, where the panel scrolls and not the window', async () => {
    const { container } = render(list({ restaurants: photoSpots() }));
    const { act } = await import('@testing-library/react');

    act(() => ioCallbacks.forEach((cb) => cb([{ isIntersecting: true }])));
    act(() => ioCallbacks.forEach((cb) => cb([{ isIntersecting: false }])));
    expect(photos(container)).toHaveLength(3);
  });

  it('lets the card photos be swiped once the prefetched gallery is in', async () => {
    const credited = (full: string) => ({
      _key: full,
      thumb: full,
      full,
      credit: 'Foto',
      creditUrl: 'https://example.com',
    });
    vi.mocked(useCachedRestaurantDetail).mockImplementation((slug) =>
      slug === 'r-0'
        ? {
            gallery: [
              // Dasselbe Asset wie das Kartenfoto, nur mit anderer Query.
              credited('photo-0?crop=1'),
              credited('gallery-a'),
              { _key: 'no-credit', thumb: 'gallery-x', full: 'gallery-x' },
              credited('gallery-b'),
            ],
          }
        : null
    );
    const { container } = render(list({ restaurants: photoSpots() }));
    const firstCard = container.querySelector<HTMLElement>('[data-list-row]')!;
    const cardPhotos = () =>
      [...firstCard.querySelectorAll('[class*=rcardPhotos] img')].map((img) => [
        img.getAttribute('src'),
        img.getAttribute('loading'),
      ]);

    // Kartenfoto vorn, Dublette und Foto ohne Credit fallen raus. Das
    // Nachbarfoto wartet, bis die Karte wirklich nah ist.
    expect(cardPhotos()).toEqual([
      ['photo-0', 'eager'],
      ['gallery-a', 'lazy'],
      ['gallery-b', 'lazy'],
    ]);
    expect(firstCard.querySelectorAll('[class*=rcardDots] > span')).toHaveLength(3);

    const { act } = await import('@testing-library/react');
    act(() => ioCallbacks.forEach((cb) => cb([{ isIntersecting: true }])));
    expect(cardPhotos().map(([, loading]) => loading)).toEqual(['eager', 'eager', 'lazy']);

    // Ein Spot ohne Galerie bleibt ein Foto ohne Punkte.
    const second = container.querySelectorAll<HTMLElement>('[data-list-row]')[1];
    expect(second.querySelectorAll('img')).toHaveLength(1);
    expect(second.querySelector('[class*=rcardDots]')).toBeNull();
  });
});

describe('RestaurantList card', () => {
  it('submits the selected spot from its native button', () => {
    const onSelect = vi.fn();
    render(list({ restaurants: spots(1), onSelect }));
    const card = screen.getByRole('button');
    expect(card.tagName).toBe('BUTTON');
    expect(card.getAttribute('type')).toBe('submit');
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

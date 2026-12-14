// @vitest-environment jsdom

import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/i18n', () => ({ useTranslation: () => ({ lang: 'de', t: (key: string) => key }) }));
vi.mock('./RestaurantGalleryLightbox', () => ({ default: () => null }));

import type { RestaurantGalleryImage } from '@/lib/map/useRestaurantDetail';
import RestaurantGallery from './RestaurantGallery';
import { rememberSpotPhoto } from '@/lib/map/spotGallery';

const photos = (n: number): RestaurantGalleryImage[] =>
  Array.from({ length: n }, (_, i) => ({
    _key: `p${i}`,
    thumb: `https://img/${i}`,
    full: `https://img/${i}`,
  }));

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const rail = (container: HTMLElement) => container.querySelector<HTMLElement>('[role="region"]')!;
const dots = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('span[aria-hidden="true"] > span'));

describe('RestaurantGallery', () => {
  beforeEach(() => {
    mockReducedMotion(false);
  });
  afterEach(() => vi.restoreAllMocks());

  it('zeigt einen Punkt pro Foto, den aktuellen hervorgehoben', () => {
    const { container, getByText } = render(
      <RestaurantGallery images={photos(4)} restaurantName="Volk" slug="volk" />,
    );
    const all = dots(container);
    expect(all).toHaveLength(4);
    expect(all[0].className).toContain('rdHeroPhotoDotOn');
    expect(all.slice(1).every((d) => !d.className.includes('rdHeroPhotoDotOn'))).toBe(true);
    expect(getByText('map.photos 1/4')).toBeTruthy();
  });

  it('zeigt bei einem Foto keine Punkte', () => {
    const { container } = render(<RestaurantGallery images={photos(1)} restaurantName="Volk" slug="volk" />);
    expect(dots(container)).toHaveLength(0);
  });

  it.each([true, false])('blättert um den Abstand der Fotostarts und erkennt das letzte Bild (reduce=%s)', (reduce) => {
    mockReducedMotion(reduce);
    const { container } = render(
      <RestaurantGallery images={photos(4)} restaurantName="Volk" slug="volk" />,
    );
    const el = rail(container);
    Object.defineProperty(el, 'clientWidth', { value: 380 });
    Object.defineProperty(el.children[1], 'offsetLeft', { value: 330 });
    el.scrollTo = vi.fn();
    fireEvent.keyDown(el, { key: 'ArrowRight' });
    expect(el.scrollTo).toHaveBeenCalledWith({ left: 330, behavior: reduce ? 'instant' : 'smooth' });
    el.scrollLeft = 940;
    fireEvent.scroll(el);
    expect(dots(container)[3].className).toContain('rdHeroPhotoDotOn');
  });

  it('öffnet auf dem Foto, das zuletzt in der Liste zu sehen war', () => {
    const width = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockReturnValue(300);
    // Die Liste hatte dasselbe Asset mit anderen Bild-Parametern.
    rememberSpotPhoto('mitte-spot', { _key: 'x', thumb: 'x', full: 'https://img/2?w=600' });
    const { container, getByText } = render(
      <RestaurantGallery images={photos(4)} restaurantName="Volk" slug="mitte-spot" />,
    );
    expect(rail(container).scrollLeft).toBe(600);
    expect(dots(container)[2].className).toContain('rdHeroPhotoDotOn');
    expect(getByText('map.photos 3/4')).toBeTruthy();
    width.mockRestore();
  });
});

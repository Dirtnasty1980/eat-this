// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n/translations';
import type { MapRestaurant } from '@/lib/types';
import RestaurantList from './RestaurantList';

const locale = vi.hoisted(() => ({ lang: 'de' as 'de' | 'en' }));
vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    lang: locale.lang,
    t: (key: string) => {
      const map = translations[locale.lang].map;
      return map[key.slice(4) as keyof typeof map] ?? key;
    },
  }),
}));
vi.mock('@/lib/map', async () => ({
  abbreviateBezirk: (value: string | null) => value,
  getOpenStatus: (await import('@/lib/map/openingHours')).getOpenStatus,
  resolvePeek: () => ({ kind: 'none' }),
}));
vi.mock('@/lib/map/useRestaurantDetail', () => ({
  prefetchRestaurantDetail: vi.fn(),
  useCachedRestaurantDetail: () => null,
}));

const restaurant = {
  _id: 'restaurant-1',
  slug: 'restaurant-1',
  name: 'Test Restaurant',
  lat: 52.5,
  lng: 13.4,
  openingHours: [{ days: 'Mo–Fr', hours: '12:00-15:00' }],
  categories: [],
  mustEatCount: 0,
} as unknown as MapRestaurant;

function list(initialBerlinTime?: Date) {
  return (
    <RestaurantList
      initialBerlinTime={initialBerlinTime}
      restaurants={[restaurant]}
      selectedId={null}
      onSelect={vi.fn()}
      primaryMustEats={new Map()}
      unlockedIds={new Set()}
      revealedMustEatIds={new Set()}
      userLocation={null}
      visibleRows={12}
      onNeedMoreRows={vi.fn()}
    />
  );
}

describe('RestaurantList hydration', () => {
  afterEach(() => {
    locale.lang = 'de';
    vi.useRealTimers();
  });

  it.each([
    ['de', '2027-01-11T09:00', 'Geschlossen · Öffnet 12:00'],
    ['de', '2027-01-11T11:55', 'Geschlossen · Öffnet 12:00'],
    ['de', '2027-01-10T11:55', 'Geschlossen · Öffnet Mo 12:00'],
    ['en', '2027-01-10T11:55', 'Closed · Opens Mon 12:00'],
  ] as const)('shows the next opening in the initial %s list at %s', (lang, time, label) => {
    locale.lang = lang;
    expect(renderToString(list(new Date(time)))).toContain(label);
  });

  it('updates the initial status at the start of lunch in Berlin', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-11T11:00:00Z'));
    const view = list(new Date('2027-01-11T11:59'));
    const container = document.createElement('div');
    document.body.append(container);
    container.innerHTML = renderToString(view);
    expect(container.textContent).toContain('Geschlossen · Öffnet 12:00');
    render(view, { container, hydrate: true });
    expect(screen.getByText('Geöffnet · Schließt 15:00')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

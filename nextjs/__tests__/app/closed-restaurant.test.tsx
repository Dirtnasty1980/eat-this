import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import RestaurantPage, { generateMetadata } from '@/app/[locale]/restaurant/[slug]/page';
import { getInitialSpotMustEatData } from '@/lib/must-eat/public-card-data.server';

vi.mock('next-intl/server', () => ({ setRequestLocale: vi.fn() }));
vi.mock('@/lib/seo/metadataSource', () => ({ metadataSource: (read: () => unknown) => read() }));
vi.mock('@/lib/must-eat/public-card-data.server', () => ({ getInitialSpotMustEatData: vi.fn() }));
vi.mock('@/lib/sanity.server', () => ({
  getRestaurantPageData: async () => ({
    restaurant: {
      name: 'Archiv',
      isOpen: false,
      isClosed: false,
      openingHours: [{ days: 'Daily', hours: '10:00–22:00' }],
      tip: 'Alter Tipp',
      shortDescription: 'Alte Empfehlung',
      reservationUrl: 'https://example.org/reserve',
      menuUrl: 'https://example.org/menu',
    },
    mustEats: [{ _id: 'card' }],
    articles: [],
    siblings: [],
  }),
}));

describe('permanently closed restaurants', () => {
  it.each([['de', 'Dauerhaft geschlossen'], ['en', 'Permanently closed']])(
    'keeps the %s link without advertising a visit',
    async (locale, label) => {
      const props = { params: Promise.resolve({ locale, slug: 'archiv' }) };
      const metadata = await generateMetadata(props);
      expect(metadata.robots).toBe('noindex,follow');
      expect(metadata.title).toEqual({ absolute: `Archiv – ${label}` });
      expect(metadata.description).toContain(label);
      const html = renderToStaticMarkup(await RestaurantPage(props));
      expect(html).toContain('Archiv');
      expect(html).toContain(label);
      expect(html).not.toMatch(/10:00|Alter Tipp|Alte Empfehlung|example\.org|map\?r=|application\/ld\+json/);
      expect(getInitialSpotMustEatData).not.toHaveBeenCalled();
    }
  );
});

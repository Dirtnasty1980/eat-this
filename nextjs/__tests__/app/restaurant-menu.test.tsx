import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import RestaurantPage, { generateMetadata } from '@/app/[locale]/restaurant/[slug]/page';
import type { Restaurant } from '@/lib/types';

const read = vi.hoisted(() => vi.fn());
vi.mock('next-intl/server', () => ({ setRequestLocale: vi.fn() }));
vi.mock('@/lib/seo/metadataSource', () => ({ metadataSource: (get: () => unknown) => get() }));
vi.mock('@/lib/sanity.server', () => ({ getRestaurantPageData: read }));
vi.mock('@/lib/must-eat/public-card-data.server', () => ({ getInitialSpotMustEatData: async () => ({}) }));
vi.mock('@/app/components/RestaurantDiscovery', () => ({ default: () => null }));
vi.mock('@/app/components/SpotArrival', () => ({ default: () => null }));
vi.mock('@/app/components/MapIntentLink', () => ({ default: () => null }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

const menuUrl = 'https://restaurant.example/menu';
async function render(overrides: Partial<Restaurant>, locale = 'de') {
  const spot = {
    name: 'Testbistro', slug: 'testbistro', priceRange: { min: 20, max: 30 },
    description: 'Bistro am Park.', descriptionEn: 'Bistro by the park.',
    tip: 'Die Pasta teilen.', tipEn: 'Share the pasta.', menuUrl, ...overrides,
  };
  read.mockResolvedValue({ restaurant: spot, mustEats: [], siblings: [], articles: [] });
  const props = { params: Promise.resolve({ locale, slug: spot.slug }) };
  const meta = await generateMetadata(props);
  const html = renderToStaticMarkup(await RestaurantPage(props));
  return { title: meta.title, html };
}

describe('Restaurant menu and contact links', () => {
  it.each([['de', 'Speisekarte', 'Die Pasta teilen.'], ['en', 'Menu', 'Share the pasta.']])(
    'links one menu beside the tip and in the structured data (%s)', async (locale, label, tip) => {
      const { html, title } = await render({ website: menuUrl }, locale);
      expect(title).toEqual({ absolute: expect.stringContaining(label) });
      expect(html).toContain(`"hasMenu":"${menuUrl}"`);
      expect(html.split(`href="${menuUrl}"`)).toHaveLength(2);
      const section = html.split('id="spot-tip"')[1].split('</section>')[0];
      expect(section).toContain(tip);
      expect(section).toContain(`>${label}</a>`);
    }
  );

  it.each([['de', 'Frühstück'], ['en', 'Breakfast']])(
    'links every category once in the facts without a featured recommendation (%s)', async (locale, label) => {
      const breakfast = { slug: 'breakfast', name: 'Frühstück', nameEn: 'Breakfast' };
      const { html } = await render({
        categories: [breakfast, { slug: 'lunch', name: 'Lunch' }, breakfast],
      }, locale);
      const facts = html.split('id="spot-facts"')[1].split('</section>')[0];
      expect(facts.match(/href="\/kategorie\/breakfast"/g)).toHaveLength(1);
      expect(facts).toContain(`>${label}</a>`);
      expect(facts).toContain('href="/kategorie/lunch"');
    }
  );

  it('keeps the menu in the facts if a tip is missing', async () => {
    const { html } = await render({ tip: undefined });
    expect(html).not.toContain('id="spot-tip"');
    expect(html.split('id="spot-facts"')[1]).toContain(`href="${menuUrl}"`);
  });

  it.each([undefined, 'javascript:void(0)', 'https://www.instagram.com/testbistro/'])(
    'does not promise a menu for %s', async url => {
      const { title, html } = await render({ menuUrl: url, instagramHandle: '@testbistro' });
      expect(title).toEqual({ absolute: expect.not.stringContaining('Speisekarte') });
      expect(html).not.toMatch(/hasMenu|Speisekarte|javascript:void/);
      expect(html).toContain('href="https://www.instagram.com/testbistro/"');
      expect(html).toContain('>Instagram</a>');
    }
  );

  it('does not advertise a menu during a temporary closure', async () => {
    const { html, title } = await render({ isClosed: true });
    expect(html).not.toContain(menuUrl);
    expect(title).toEqual({ absolute: expect.not.stringContaining('Speisekarte') });
  });

  it.each([
    ['file-asto', 'file-asto-taverna', 'Kreuzberg'],
    ['file-asto-taverna', 'file-asto', 'Prenzlauer Berg'],
  ])('links %s to the other address', async (slug, destination, district) => {
    const { html } = await render({ slug, menuUrl: undefined });
    expect(html).toContain(`href="/restaurant/${destination}"`);
    expect(html).toContain(district);
  });
});

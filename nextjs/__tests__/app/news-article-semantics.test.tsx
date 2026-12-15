import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ prefetch: vi.fn() }),
  Link: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/PortableTextRenderer', () => ({
  extractHeadings: () => [],
  PortableTextRenderer: ({
    renderSpotCard,
  }: {
    renderSpotCard?: (block: {
      _type: 'spotCard';
      restaurantName: string;
      restaurantSlug: string;
      district: string;
      restaurantPhoto: string;
      cuisineType: string;
    }) => ReactNode;
  }) =>
    renderSpotCard?.({
      _type: 'spotCard',
      restaurantName: 'Sofi',
      restaurantSlug: 'sofi',
      district: 'Mitte',
      restaurantPhoto: '/sofi.webp',
      cuisineType: 'Bakery',
    }) ?? null,
}));
vi.mock('@/app/components/SiteFooter', () => ({ default: () => <footer role="contentinfo" /> }));
vi.mock('@/app/components/NewsArticleShare', () => ({ default: () => null }));
vi.mock('@/app/components/Breadcrumbs', () => ({ default: () => <nav aria-label="Breadcrumb" /> }));

import NewsArticleShell from '@/app/components/NewsArticleShell';

describe('NewsArticleShell semantics', () => {
  it('exposes one main landmark containing the editorial article', () => {
    const html = renderToStaticMarkup(
      <NewsArticleShell
        article={{
          _id: 'news-1',
          slug: 'pizza-in-berlin',
          title: 'Pizza in Berlin',
          titleDe: 'Pizza in Berlin',
          date: '2026-07-14',
          content: [],
          contentDe: [],
        }}
        locale="de"
        isActive
      />
    );

    expect(html.match(/<main\b/g)).toHaveLength(1);
    expect(html).toMatch(/<main\b[^>]*><article>/);
    expect(html).toContain('<h1');
    // Das ganze Spotlabel ist ein einziges Linkziel für die Tastatur.
    const spots = html.match(/<a [^>]*href="\/restaurant\/sofi"[^>]*>[\s\S]*?<\/a>/g);
    expect(spots).toHaveLength(1);
    expect(spots?.[0]).toContain('src="/sofi.webp"');
    expect(spots?.[0]).toContain('Sofi');
    expect(spots?.[0]).toContain('Mitte');
  });
});

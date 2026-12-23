import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { RestaurantArticleCard } from '@/lib/types';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import RestaurantArticlesSection from '@/app/components/RestaurantArticlesSection';

const card = (over: Partial<RestaurantArticleCard> = {}): RestaurantArticleCard => ({
  _id: 'a1',
  slug: 'kolo-coffee-berlin',
  title: 'Where I Drink My Coffee Now',
  titleDe: 'Wo ich jetzt meinen Kaffee trinke',
  categoryLabel: 'Guides',
  categoryLabelDe: 'Guides',
  date: '2026-08-27',
  imageUrl: 'https://cdn.example/kolo.jpg',
  ...over,
});

const render = (article?: RestaurantArticleCard, locale: 'de' | 'en' = 'de') =>
  renderToStaticMarkup(<RestaurantArticlesSection articles={article ? [article] : []} locale={locale} />);

describe('RestaurantArticlesSection', () => {
  const guide = { slug: 'beste-cafes-berlin', title: 'Cafés in Berlin', noIndex: false };

  it('omits empty and unlisted recommendations', () => {
    expect(render()).toBe('');
    expect(renderToStaticMarkup(
      <RestaurantArticlesSection articles={[]} guide={{ ...guide, noIndex: true }} locale="de" />
    )).toBe('');
  });

  it('prefers a direct article and otherwise links the category guide', () => {
    const direct = renderToStaticMarkup(
      <RestaurantArticlesSection articles={[card()]} guide={guide} locale="de" />
    );
    expect(direct).toContain('/news/kolo-coffee-berlin');
    expect(direct).not.toContain('/news/beste-cafes-berlin');
    const fallback = renderToStaticMarkup(<RestaurantArticlesSection articles={[]} guide={guide} locale="de" />);
    expect(fallback).toContain('/news/beste-cafes-berlin');
    expect(fallback).toContain('>Cafés in Berlin</strong>');
  });

  it('links both stories in editorial order and in the page language', () => {
    const second = card({ slug: 'beste-cafes-berlin', title: 'Cafés in Berlin', titleDe: 'Berliner Cafés' });
    const html = renderToStaticMarkup(
      <RestaurantArticlesSection articles={[card(), second]} locale="en" />
    );
    expect(html.match(/href="[^"]+"/g)).toEqual([
      'href="/news/kolo-coffee-berlin"', 'href="/news/beste-cafes-berlin"',
    ]);
    expect(html).toContain('>Cafés in Berlin</strong>');
    expect(html).not.toContain('Berliner Cafés');
  });

  it('shows a localized title, issue number and date next to the cover', () => {
    const html = render(card({ issue: 21 }));
    expect(html).toContain('data-cover-issue="21"');
    expect(html).toContain('>Wo ich jetzt meinen Kaffee trinke</strong>');
    expect(html.indexOf('data-magazine-cover')).toBeLessThan(html.indexOf('>Wo'));
    expect(html).toContain('<time dateTime="2026-08-27">');
    expect(html).toContain('Issue 21');
    expect(render(card(), 'en')).toContain('>Where I Drink My Coffee Now</strong>');
  });

  it('survives a missing image and date', () => {
    expect(render(card({ imageUrl: undefined, date: undefined }))).toContain('Wo ich jetzt meinen Kaffee trinke');
  });
});

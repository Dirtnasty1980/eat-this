import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { RestaurantCard } from '@/lib/types';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: () => {}, prefetch: () => {} }),
}));

import MagazineShelf from './MagazineShelf';
import {
  IssueSpots,
  spotAnchor,
} from '@/app/components/HubIssue';

const spot = (slug: string, over: Partial<RestaurantCard> = {}): RestaurantCard => ({
  _id: slug,
  name: slug.replace(/-/g, ' '),
  slug,
  cuisineType: 'Italian',
  priceRange: { min: 10, max: 20, currency: 'EUR' },
  photo: `https://cdn.sanity.io/images/p/d/${slug}.jpg`,
  ...over,
});
describe('IssueSpots', () => {
  const html = renderToStaticMarkup(
    <IssueSpots
      restaurants={[spot('romeos', { shortDescription: 'Sandwiches.', district: 'Mitte' })]}
      locale="de"
    />
  );

  it('only labels curated favorites, leaving the alphabetical opening and directory unmarked', () => {
    const restaurants = [spot('first-1200x900'), spot('second-1200x900')];
    const favorites = renderToStaticMarkup(<IssueSpots restaurants={restaurants} locale="de" favorites />);
    const directory = renderToStaticMarkup(<IssueSpots restaurants={restaurants} locale="en" layout="directory" />);
    expect(favorites.match(/aria-label="Eat This Favorite"/g)).toHaveLength(restaurants.length);
    expect(html).not.toContain('Eat This Favorite');
    expect(directory).not.toContain('Eat This Favorite');
    expect(directory).toContain('w=640&amp;h=480');
  });

  it('keeps a stable spot anchor', () => {
    expect(html).toContain(`id="${spotAnchor('romeos')}"`);
  });

  it('uses a single spot link for the whole card', () => {
    expect(html).toMatch(/<h3[^>]*><a href="\/restaurant\/romeos"/);
    expect(html.match(/href="\/restaurant\/romeos"/g)).toHaveLength(1);
    expect(html).not.toContain('/map?');
  });

  it('prints description, cuisine and price', () => {
    expect(html).toContain('data-spot-variant="featured"');
    expect(html).not.toContain('>Mitte</span>');
    expect(html).toContain('Sandwiches.');
    expect(html.replace(/<[^>]+>/g, '')).toContain('Italienisch · 10–20 €');
    // Jeder Teil bleibt beisammen: der Preis bricht nie mitten durch.
    expect(html).toMatch(/price[^"]*">10–20 €<\/span>/);
  });
});

describe('IssueSpots on a category page', () => {
  it('uses the same photo size for every favorite and prioritizes only the first', () => {
    const html = renderToStaticMarkup(
      <IssueSpots restaurants={Array.from({ length: 10 }, (_, n) => spot(`spot-${n}-1200x800`))} locale="en" kind="category" />
    );
    const cards = html.split('<article ').slice(1);
    expect(cards.filter(card => card.includes('444px'))).toHaveLength(10);
    expect(cards[0]).toContain('fetchPriority="high"');
    expect(cards.slice(1).every(card => card.includes('loading="lazy"'))).toBe(true);
    expect(html).toContain('w=640&amp;h=480');
    expect(html).toContain('loading="lazy"');
  });

  it('renders a localized ordering tip as public text in editorial cards', () => {
    const html = renderToStaticMarkup(
      <IssueSpots
        restaurants={[
          spot('pizza', { tip: 'Die Margherita nehmen.', tipEn: 'Order the Margherita.' }),
          spot('other', { tip: 'Zum Teilen bestellen.' }),
        ]}
        locale="en"
        kind="category"
        showTipsInline
      />
    );
    expect(html).toContain('<strong>Order the Margherita.</strong>');
    expect(html).not.toContain('<details');
    expect(html).not.toContain('Zum Teilen bestellen.');
  });

  it('names the district, which the page itself does not', () => {
    const html = renderToStaticMarkup(
      <IssueSpots
        restaurants={[spot('stoke', { bezirk: { name: 'Kreuzberg' } })]}
        locale="de"
        kind="category"
      />
    );
    expect(html.replace(/<[^>]+>/g, '')).toContain('Kreuzberg · Italienisch · 10–20 €');
  });

  it('keeps the name link and omits the placeholder when a directory spot has no photo', () => {
    const html = renderToStaticMarkup(
      <IssueSpots restaurants={[spot('cafe', { photo: undefined })]} locale="de" layout="directory" />
    );
    expect(html).toContain('href="/restaurant/cafe"');
    expect(html).not.toContain('data-spot-photo');
    expect(html).not.toContain('et-label');
  });

  it.each([1, 13])('uses the directory layout without Must Eat labels for %i more spots', count => {
    const restaurants = Array.from({ length: count }, (_, n) =>
      spot(`spot-${n}`, { district: 'Mitte', mustEatCount: 1, shortDescription: 'Pizza aus dem Holzofen.' })
    );
    const html = renderToStaticMarkup(
      <IssueSpots restaurants={restaurants} locale="de" kind="category" layout="directory" />
    );
    expect(html.match(/data-spot-variant="directory"/g)).toHaveLength(count);
    expect(html.match(/class="et-label"/g)).toHaveLength(count);
    expect(html).toContain('Mitte · Italienisch');
    expect(html).toContain('Pizza aus dem Holzofen.');
    expect(html).not.toContain('Must Eat');
  });
});

describe('MagazineShelf', () => {
  // Der Schluss der Übersichten.
  it('lays out the newest issues and a way to all of them', () => {
    const html = renderToStaticMarkup(
      <MagazineShelf
        issues={[
          { slug: 'crapulix', title: 'Crapulix', date: null, issue: 27, cover: null },
          {
            slug: 'franzoesisch',
            title: 'Französisch',
            date: null,
            issue: 26,
            cover: null,
          },
        ]}
        locale="de"
        heading="Aus dem Magazin"
      />
    );
    expect(html).toContain('href="/news/crapulix"');
    expect(html).toContain('href="/news/franzoesisch"');
    expect(html).toContain('href="/news"');
    expect(html).toContain('Zum Magazin');
  });

  it('stays away without issues', () => {
    expect(renderToStaticMarkup(<MagazineShelf issues={[]} locale="de" heading="x" />)).toBe('');
  });
});

describe('page ground', () => {
  it('uses the shared canvas for public content', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    expect(css).toContain('html[data-active-page] .app-pages {\n  background: var(--et-ground);');
  });
});

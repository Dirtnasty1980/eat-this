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

import {
  IssueMagazine,
  IssueRegister,
  IssueSpots,
  spotAnchor,
} from '@/app/components/HubIssue';

const spot = (slug: string, over: Partial<RestaurantCard> = {}): RestaurantCard => ({
  _id: slug,
  name: slug.replace(/-/g, ' '),
  slug,
  cuisineType: 'Italian',
  priceRange: { min: 10, max: 20, currency: 'EUR' },
  categories: [{ slug: 'pizza' } as never],
  photo: `https://cdn.sanity.io/images/p/d/${slug}.jpg`,
  ...over,
});
const facets = (r: RestaurantCard) => (r.categories ?? []).map((c) => c.slug as string);

describe('IssueSpots', () => {
  const html = renderToStaticMarkup(
    <IssueSpots
      restaurants={[spot('romeos', { shortDescription: 'Sandwiches.', tip: 'Früh kommen.' })]}
      locale="de"
      facetsOf={facets}
    />
  );

  it('keeps a stable spot anchor', () => {
    expect(html).toContain(`id="${spotAnchor('romeos')}"`);
  });

  it('uses a single spot link for the whole card', () => {
    expect(html).toMatch(/<h3[^>]*><a href="\/restaurant\/romeos"/);
    expect(html.match(/href="\/restaurant\/romeos"/g)).toHaveLength(1);
    expect(html).not.toContain('/map?');
  });

  it('keeps the tip separate from the card link without duplicate buttons', () => {
    expect(html).toContain('<details');
    expect(html).not.toContain('>Zum Spot</a>');
    expect(html).not.toContain('>Zur Map</a>');
  });

  it('prints description, tip, cuisine and price', () => {
    expect(html).toContain('Sandwiches.');
    expect(html).toContain('Tipp');
    expect(html).toContain('Früh kommen.');
    expect(html.replace(/<[^>]+>/g, '')).toContain('Italienisch · 10–20 €');
    // Jeder Teil bleibt beisammen: der Preis bricht nie mitten durch.
    expect(html).toMatch(/metaPart[^"]*">10–20 €<\/span>/);
  });
});

describe('IssueRegister', () => {
  it('groups the spots under their first letter, accents folded', () => {
    const html = renderToStaticMarkup(
      <IssueRegister
        restaurants={[spot('aerde'), spot('albatross'), spot('oekolo', { name: 'Öko' })]}
        locale="de"
        facetsOf={facets}
      />
    );
    const letters = [...html.matchAll(/aria-hidden="true">([A-Z#])<\/p>/g)].map((m) => m[1]);
    expect(letters).toEqual(['A', 'O']);
    expect(html).toContain('href="/restaurant/albatross"');
  });
});

describe('IssueSpots on a category page', () => {
  it('prioritizes only the lead photo and sizes it for the landscape frame', () => {
    const html = renderToStaticMarkup(
      <IssueSpots restaurants={[spot('first-1024x684'), spot('next-1200x800')]}
        locale="en" facetsOf={facets} layout="editorial" />
    );
    const photos = html.match(/<img [^>]+>/g)!;
    expect(photos[0]).toContain('fetchPriority="high"');
    expect(photos[0]).toContain('640w');
    // On portrait phones only the actual 16:10 frame should cross the network.
    expect(html).toMatch(/<source [^>]*media="[^"]*portrait[^"]*"[^>]+w=640&amp;h=400/);
    expect(photos[0]).toContain('sizes="(max-width: 767px) calc(92vw * 1), calc(660px * 1)"');
    expect(photos[1]).toContain('loading="lazy"');
    expect(photos[1]).toContain('fetchPriority="low"');
    expect(photos[1]).toContain('w=192&amp;h=192');
  });

  it('renders a localized ordering tip as public text in editorial cards', () => {
    const html = renderToStaticMarkup(
      <IssueSpots
        restaurants={[
          spot('pizza', { tip: 'Die Margherita nehmen.', tipEn: 'Order the Margherita.' }),
          spot('other', { tip: 'Zum Teilen bestellen.' }),
        ]}
        locale="en"
        facetsOf={facets}
        layout="editorial"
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
        restaurants={[spot('stoke', { bezirk: { name: 'Kreuzberg', slug: 'kreuzberg' } })]}
        locale="de"
        facetsOf={facets}
        showDistrict
      />
    );
    expect(html.replace(/<[^>]+>/g, '')).toContain('Italienisch · Kreuzberg · 10–20 €');
  });
});

describe('IssueMagazine', () => {
  // Der Schluss der Übersichten.
  it('lays out the newest issues and a way to all of them', () => {
    const html = renderToStaticMarkup(
      <IssueMagazine
        issues={[
          { slug: 'crapulix', title: 'Crapulix', image: null, date: null, issue: 27, cover: null },
          {
            slug: 'franzoesisch',
            title: 'Französisch',
            image: null,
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
    expect(html).toContain('Alle Ausgaben');
  });

  it('stays away without issues', () => {
    expect(renderToStaticMarkup(<IssueMagazine issues={[]} locale="de" heading="x" />)).toBe('');
  });
});

describe('page ground', () => {
  it('uses the shared canvas for public content', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    expect(css).toContain('html[data-active-page] .app-pages {\n  background: var(--et-ground);');
  });
});

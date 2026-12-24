import { beforeEach, describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { MustEatPreview } from '@/lib/sanity.server';
import { translations } from '@/lib/i18n/translations';

const account = vi.hoisted(() => ({ uid: null as string | null, dataUid: null as string | null, loading: false, open: [] as string[] }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: account.uid ? { uid: account.uid } : null, loading: account.loading }) }));
vi.mock('@/lib/map/useMapData', () => ({
  useMapData: () => ({
    dataUid: account.dataUid,
    mustEats: [
      { _id: 'me-1', dish: 'ODB Sandwich', description: 'Mit Grünkohl', descriptionEn: 'With kale', image: '/api/must-eat-image/me-1?v=owned' },
      { _id: 'me-2', dish: 'Spicy Thai Sausage', description: 'Mit Kartoffelpüree.', descriptionEn: 'With mash.', image: '/api/must-eat-image/me-2?v=owned' },
      { _id: 'me-3', dish: 'Olive Oil Gin Fizz', description: 'Gin und Zitrone', image: '/api/must-eat-image/me-3?v=owned' },
    ],
    revealedMustEatIds: new Set(account.open),
  }),
}));

import MustEatTeaserSection from '@/app/components/MustEatTeaserSection';

const routerStub = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
} as unknown as AppRouterInstance;

const mustEats = (...ids: string[]): MustEatPreview[] =>
  ids.map((_id, index) => ({ _id, order: index + 1 }) as MustEatPreview);

function render(list: MustEatPreview[], locale: 'de' | 'en' = 'de', publicOpen = false) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={routerStub}>
      <NextIntlClientProvider
        locale={locale}
        messages={translations[locale]}
        timeZone="Europe/Berlin"
      >
        <MustEatTeaserSection
          mustEats={list}
          initialData={{ restaurants: [], categories: [], mustEats: list.map(card => ({ ...card, restaurant: { _id: 'sofi', name: 'SOFI', slug: 'sofi', lat: 0, lng: 0 }, image: publicOpen ? '/api/must-eat-image/'+card._id+'?v=public' : undefined })), totalCount: 0, revealedMustEatIds: publicOpen ? list.map(card => card._id) : [] }}
          mapHref="/map?r=sofi"
          name="SOFI"
          locale={locale}
        />
      </NextIntlClientProvider>
    </AppRouterContext.Provider>
  );
}

describe('MustEatTeaserSection', () => {
  beforeEach(() => { account.uid = null; account.dataUid = null; account.loading = false; account.open = []; });

  it('shows an account-owned card and keeps other cards covered', () => {
    account.uid = account.dataUid = 'owner'; account.open = ['me-1'];
    const html = render(mustEats('me-1', 'me-2'));
    expect(html).toContain('v=owned');
    expect(html.match(/data-card-state="open"/g)).toHaveLength(1);
    expect(html).toContain('href="/map?me=me-2"');
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('card-back-360');
    expect(html).toContain('aria-label="Karte 2 von 2 auf der Map aufdecken"');
    expect(html).toContain('>Auf der Map <span>aufdecken</span>');
    expect(html).not.toContain('et-btn');
    expect(html).not.toMatch(/Spicy Thai Sausage|Kartoffelpüree|me-2\?v=owned/);
    const en = render(mustEats('me-1', 'me-2'), 'en');
    expect(en).toContain('aria-label="Reveal card 2 of 2 on the map"');
    expect(en).toContain('>Reveal on the <span>map</span>');
    expect(en).not.toContain('et-btn');
    expect(en).toContain('href="/en/map?me=me-2"');
  });

  it('pairs each open card with its own localized copy and hides covered details', () => {
    account.uid = account.dataUid = 'owner';
    account.open = ['me-2', 'me-1'];
    const cards = mustEats('me-1', 'me-2', 'me-3');
    const de = render(cards);
    const items = de.match(/<li>.*?<\/li>/g) ?? [];
    expect(de.match(/<ul\b/g)).toHaveLength(1);
    expect(de).toContain('>Must Eats.</h2>');
    expect(items).toHaveLength(3);
    expect(items[0]).toMatch(/me-1.*<h3.*ODB.*Sandwich.*<p>Mit Grünkohl\.<\/p>/);
    expect(items[1]).toMatch(/me-2.*<h3.*Spicy Thai.*Sausage.*<p>Mit Kartoffelpüree\.<\/p>/);
    expect(items[2]).toContain('href="/map?me=me-3"');
    expect(items[2]).toContain('>Auf der Map <span>aufdecken</span></span></a>');
    expect(de).not.toMatch(/Gin Fizz|Gin und Zitrone|me-3\?v=owned/);
    const en = render(cards, 'en');
    expect(en).toContain('<p>With kale.</p>');
    expect(en).toContain('<p>With mash.</p>');
    expect(en).toContain('>Reveal on the <span>map</span></span></a>');
    expect(en).not.toContain('Kartoffelpüree');

    account.open.push('me-3');
    const all = render(cards);
    expect(all.match(/<h3/g)).toHaveLength(3);
    expect(all).toContain('Olive Oil<br/><span>Gin Fizz</span>');
    expect(all).toContain('<p>Gin und Zitrone.</p>');
    expect(all).not.toContain('card-back-360');
    expect(all).not.toContain('Auf der Map');
  });

  it('lets every revealed card open at full size, including a fourth card', () => {
    const html = render(mustEats('a', 'b', 'c', 'd'), 'en', true);
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(4);
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('card-back-360');
  });

  it('shows public artwork before auth resolves and keeps it during cache loading', () => {
    account.loading = true;
    expect(render(mustEats('me-1'), 'de', true)).toContain('v=public');
    account.loading = false; account.uid = account.dataUid = 'owner';
    expect(render(mustEats('me-1'), 'de', true)).toContain('v=public');
    expect(render(mustEats('me-1'), 'de', true)).toContain('data-card-state="open"');
  });

  it('hides stale private artwork after sign-out or account changes', () => {
    account.dataUid = 'old-account'; account.open = ['me-1'];
    expect(render(mustEats('me-1'))).not.toContain('v=owned');
    account.uid = 'new-account';
    expect(render(mustEats('me-1'))).not.toContain('v=owned');
    account.uid = 'old-account'; account.loading = true;
    expect(render(mustEats('me-1'))).not.toContain('v=owned');
  });

  it('renders nothing when the restaurant has no must-eat', () => {
    expect(render([])).toBe('');
  });

  it('gives each covered card a real href to its own must-eat detail', () => {
    const html = render(mustEats('me-1', 'me-2'));

    expect(html).toContain('href="/map?me=me-1"');
    expect(html).toContain('href="/map?me=me-2"');
    expect(render(mustEats('me-1'), 'en')).toContain('href="/en/map?me=me-1"');
    expect(html).not.toContain('<button');
  });

  it('never falls back to the bare map', () => {
    const html = render(mustEats('me-1'));

    expect(html).not.toMatch(/href="\/(en\/)?map"/);
  });

  it('counts the cards and names the spot, in both languages', () => {
    expect(render(mustEats('a'))).toContain(
      'Ein Gericht von SOFI hat es auf unsere Karten geschafft.'
    );
    expect(render(mustEats('a', 'b'))).toContain(
      'Zwei Gerichte von SOFI haben es auf unsere Karten geschafft.'
    );
    expect(render(mustEats('a', 'b'), 'en')).toContain(
      'Two dishes from SOFI made it onto our cards.'
    );
  });

  it('groups the hint while keeping both covered cards separately linked', () => {
    account.uid = account.dataUid = 'owner';
    account.open = ['me-1'];
    const cards = mustEats('me-1', 'me-2', 'me-3');
    const html = render(cards);
    expect(html.match(/data-card-state="covered"/g)).toHaveLength(2);
    expect(html.match(/>Auf der Map /g)).toHaveLength(1);
    expect(html).toContain('href="/map?r=sofi"');
    expect(html.match(/<a\b[^>]*rel="nofollow"/g)).toHaveLength(3);
    expect(render(cards, 'en')).toContain('href="/en/map?r=sofi"');
  });

  it('keeps one shared hint when all cards are covered', () => {
    const html = render(mustEats('me-1', 'me-2'));
    expect(html.match(/<a\b[^>]*href="\/map\?me=[^"]+"/g)).toHaveLength(2);
    expect(html).not.toContain('et-btn');
    expect(html.match(/>Auf der Map /g)).toHaveLength(1);
  });
});

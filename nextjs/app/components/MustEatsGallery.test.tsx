import { beforeEach, describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { InitialMustEatsData } from '@/lib/map/initial-surface-data';
import type { MapMustEat } from '@/lib/types';
import { translations } from '@/lib/i18n/translations';

const account = vi.hoisted(() => ({ uid: null as string | null, dataUid: null as string | null, cards: [] as MapMustEat[], open: [] as string[] }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: account.uid ? { uid: account.uid } : null, loading: false }) }));
vi.mock('@/lib/map/useMapData', () => ({ useMapData: () => ({ dataUid: account.dataUid, mustEats: account.cards, revealedMustEatIds: new Set(account.open) }) }));
beforeEach(() => { account.uid = null; account.dataUid = null; account.cards = []; account.open = []; });

import { MustEatCardZoomProvider } from './MustEatCardZoom';
import MustEatsGallery from '@/app/components/MustEatsGallery';

/** Face-up: dish, image, text. Covered: what stripCoveredMustEats and
 *  trimCoveredSpot leave over — id, order, the spot's name and district. */
const open = (order: number, o: Partial<MapMustEat> = {}): MapMustEat => ({
  _id: `m${order}`,
  order,
  dish: `Dish ${order}`,
  image: `/api/must-eat-image/m${order}?v=0123456789ab`,
  description: `Text ${order}`,
  descriptionEn: `Text EN ${order}`,
  restaurant: { _id: `r${order}`, name: `Spot ${order}`, slug: `spot-${order}`, district: 'Mitte', lat: 1, lng: 1 },
  ...o,
});
const covered = (order: number): MapMustEat => ({
  _id: `m${order}`,
  order,
  restaurant: { _id: `r${order}`, name: `Hidden ${order} Mitte`, slug: `hidden-${order}`, district: 'Mitte', lat: 0, lng: 0 },
});

// Arrives face-up first, the way selectMustEatsCatalog hands it over.
const DATA: InitialMustEatsData = {
  mustEats: [open(2), open(5), covered(1), covered(3)],
  revealedMustEatIds: ['m2', 'm5'],
};

const routerStub = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
} as unknown as AppRouterInstance;

function render(data: InitialMustEatsData = DATA, locale: 'de' | 'en' = 'de') {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={routerStub}>
      <NextIntlClientProvider locale={locale} messages={translations[locale]} timeZone="Europe/Berlin">
        <MustEatCardZoomProvider><MustEatsGallery header={null} initialMapData={data} /></MustEatCardZoomProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>
  );
}

function section(html: string): string {
  const start = html.indexOf(`data-band="open"`);
  const end = html.indexOf('</section>', start);
  return html.slice(start, end);
}

describe('MustEatsGallery', () => {
  it('includes cards collected by the current account', () => {
    account.uid = account.dataUid = 'owner'; account.cards = [open(1)]; account.open = ['m1'];
    const html = render();
    expect(section(html)).toContain('Dish 1');
    expect(html).not.toContain('hidden-1');
    expect(section(html)).toContain('Dish 2');
  });

  it('keeps private account artwork hidden after sign-out or switching accounts', () => {
    account.dataUid = 'old-owner'; account.cards = [open(1)]; account.open = ['m1'];
    expect(section(render())).not.toContain('Dish 1');
    account.uid = 'new-owner';
    expect(section(render())).not.toContain('Dish 1');
  });

  it('shows one gallery in number order without status filters', () => {
    const cards = Array.from({ length: 10 }, (_, i) => open(i + 1));
    const html = render({ mustEats: [...cards].reverse().concat(covered(11)), revealedMustEatIds: cards.map(c => c._id) });
    expect(html).not.toContain('Aufgedeckt');
    expect(html).not.toContain('Verdeckt');
    const labels = [...section(html).matchAll(/aria-label="([^"]+)"/g)].map(m => m[1]);
    expect(labels).toHaveLength(10);
    expect(labels[0]).toBe('Nr. 001, Dish 1, Spot 1');
    expect(labels[9]).toBe('Nr. 010, Dish 10, Spot 10');
    expect(html).not.toContain('Hidden 11');
  });

  it('renders the first card with a zoom control and a localized map link', () => {
    expect(render()).toContain('Dish 2, Karte vergrößern');
    expect(render()).toContain('Spot 2 · Mitte');
    expect(render(DATA, 'en')).toContain('/en/map?r=spot-2');
  });

  it('falls back to the card for a spot without a slug', () => {
    const card = open(7);
    card.restaurant.slug = '';
    expect(render({ mustEats: [card], revealedMustEatIds: ['m7'] })).toContain('/map?me=m7');
  });

  it('shows an empty state without backs when no card is available', () => {
    const html = render({ mustEats: [covered(3), covered(1)], revealedMustEatIds: [] });
    expect(html).toContain('Derzeit sind keine Karten verfügbar.');
    expect(html).not.toContain('card-back');
    expect(html).not.toContain('data-preview');
    expect(html).not.toContain('Hidden');
    expect(html).not.toContain('/api/must-eat-image/');
  });

  it('captions each face-up card with dish, spot link and ordering text', () => {
    const feature = section(render());
    expect(feature).not.toMatch(/>Nr\. 002</);
    expect(feature).toContain('Dish 2');
    expect(feature).toContain('href="/restaurant/spot-2"');
    expect(feature).not.toContain('Mitte');
    expect(feature).toContain('data-order-tip="">Text 2<');
    expect(feature).not.toContain('Text EN 2');
    expect(feature).not.toContain('Verdeckt');
  });

  it('localizes the ordering text and spot link for English guests', () => {
    const feature = section(render(DATA, 'en'));
    expect(feature).toContain('href="/en/restaurant/spot-2"');
    expect(feature).toContain('data-order-tip="">Text EN 2<');
    expect(feature).not.toContain('>Text 2<');
  });

  it('uses the localized catalogue tip from the spot when supplied', () => {
    const card = open(12, {
      orderTip: 'Mit Bananenbrot bestellen.',
      orderTipEn: 'Order with banana bread.',
    });
    const data = { mustEats: [card], revealedMustEatIds: [card._id] };
    const german = section(render(data));
    const english = section(render(data, 'en'));
    expect(german).toContain('data-order-tip="">Mit Bananenbrot bestellen.<');
    expect(english).toContain('data-order-tip="">Order with banana bread.<');
    expect(german).not.toContain('Text 12');
    expect(english).not.toContain('Text EN 12');
  });

  it('only displays numeric prices in the selected preview', () => {
    const priced = (price: string) => render({ mustEats: [open(2, { price })], revealedMustEatIds: ['m2'] });
    expect(priced('14 €')).toContain('14 €');
    expect(priced('€')).not.toMatch(/>€</);
  });

  it('skips missing artwork and ignores images without access', () => {
    const html = render({ mustEats: [open(2, { image: undefined }), open(3)], revealedMustEatIds: ['m2'] });
    expect(html).not.toContain('card-back');
    expect(html).not.toContain('Dish 2');
    expect(html).not.toContain('/api/must-eat-image/m3');
  });

  it('shows a clear empty state for an empty catalog', () => {
    expect(render({ mustEats: [], revealedMustEatIds: [] })).toContain('Derzeit sind keine Karten verfügbar.');
  });
});

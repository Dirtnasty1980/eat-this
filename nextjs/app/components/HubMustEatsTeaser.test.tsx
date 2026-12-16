// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render as mount } from '@testing-library/react';
import gsap from 'gsap';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { InitialMapData } from '@/lib/map/server-initial-map-data';
import type { MapMustEat } from '@/lib/types';
import { translations } from '@/lib/i18n/translations';

const account = vi.hoisted(() => ({ uid: null as string | null, dataUid: null as string | null, cards: [] as MapMustEat[], open: [] as string[] }));
beforeEach(() => { account.uid = null; account.dataUid = null; account.cards = []; account.open = []; });
const openLoginModal = vi.fn();
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: account.uid ? { uid: account.uid } : null, loading: false }),
  useLoginModal: () => ({ open: openLoginModal }),
}));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/lib/map', async () => {
  const actual = await vi.importActual<typeof import('@/lib/map/unlockedMustEats')>(
    '@/lib/map/unlockedMustEats'
  );
  return {
    useMapData: () => ({ dataUid: account.dataUid, mustEats: account.cards, revealedMustEatIds: new Set(account.open) }),
    useUnlockedMustEats: () => ({ unlockedIds: new Set<string>() }),
    // Real helper so the pre-mount face-up computation matches production.
    resolveUnlockedMustEatIds: actual.resolveUnlockedMustEatIds,
  };
});

import HubMustEatsTeaser from '@/app/components/HubMustEatsTeaser';
import { HomeMapDataProvider } from '@/app/components/HomeMapDataContext';

const me = (o: Partial<MapMustEat> = {}): MapMustEat => ({
  _id: 'm1',
  dish: 'Smash Burger',
  image: '/api/must-eat-image/m1?v=0123456789ab',
  restaurant: { _id: 'r1', name: 'Bar Basta', slug: 'bar-basta', lat: 52.5, lng: 13.4 },
  ...o,
});

/** A covered card as the server hands it over: stripCoveredMustEats keeps the
 *  id, the order and the restaurant, and withholds dish, image and price. */
const covered = (id: string, name: string): MapMustEat => ({
  _id: id,
  restaurant: { _id: `r-${id}`, name, slug: `slug-${id}`, lat: 52.5, lng: 13.4 },
});

const data = (mustEats: MapMustEat[], revealedMustEatIds: string[] = []): InitialMapData => ({
  restaurants: [],
  mustEats,
  categories: [],
  totalCount: 0,
  revealedMustEatIds,
});

/** Helper: same as data() but with all must-eat ids in revealedMustEatIds */
const dataRevealed = (mustEats: MapMustEat[]): InitialMapData =>
  data(
    mustEats,
    mustEats.map((m) => m._id)
  );

// useTranslation() pulls in next-intl's useRouter, which needs the app router
// context mounted. The test never navigates — a stub is enough.
const routerStub = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
} as unknown as AppRouterInstance;

function teaser(initialMapData: InitialMapData, locale: 'de' | 'en' = 'de') {
  return (
    <AppRouterContext.Provider value={routerStub}>
      <NextIntlClientProvider
        locale={locale}
        messages={translations[locale]}
        timeZone="Europe/Berlin"
      >
        <HomeMapDataProvider initialMapData={initialMapData}>
          <HubMustEatsTeaser />
        </HomeMapDataProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>
  );
}

function render(initialMapData: InitialMapData, locale: 'de' | 'en' = 'de') {
  return renderToStaticMarkup(teaser(initialMapData, locale));
}

describe('Must Eats deal during account refresh', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([false, true])('keeps dealing when account cards arrive (new card: %s)', (newCard) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('no-preference'),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
    let setVisible!: (visible: boolean) => void;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
        setVisible = (isIntersecting) => notify([{ isIntersecting }]);
      }
      observe() {}
      disconnect() {}
    });

    account.uid = 'owner';
    const publicCards = Array.from({ length: 5 }, (_, i) => me({ _id: `public-${i}` }));
    const initial = dataRevealed(publicCards);
    const { container, rerender } = mount(teaser(initial));
    setVisible(false);
    setVisible(true);
    const first = container.querySelector('li')!;
    gsap.globalTimeline.time(gsap.globalTimeline.time() + 0.15);
    expect(gsap.isTweening(first)).toBe(true);

    account.dataUid = account.uid;
    account.cards = newCard ? [me({ _id: 'owned' }), ...publicCards] : publicCards;
    account.open = account.cards.map((card) => card._id);
    rerender(teaser(initial));

    expect(container.querySelector('li')).toBe(first);
    expect(first.querySelector('a')?.getAttribute('href')).toBe(`/map?me=${account.open[0]}`);
    expect(gsap.isTweening(first)).toBe(true);
    gsap.globalTimeline.time(gsap.globalTimeline.time() + 2);
    expect(first.style.transform).toBe('');
  });
});

describe('HubMustEatsTeaser', () => {
  it('keeps a covered preview even when the account owns every card', () => {
    account.uid = account.dataUid = 'owner';
    account.cards = [me({ _id: 'owned', dish: 'ACCOUNT_DISH' })]; account.open = ['owned'];
    const html = render(data([covered('owned', 'Owned spot')]));
    expect(html).toContain('ACCOUNT_DISH');
    expect(html).toContain('data-stack-photo="covered"');
  });
  it('does not show a previous account’s private cards', () => {
    account.uid = 'new-account'; account.dataUid = 'old-account';
    account.cards = [me({ dish: 'PRIVATE_OLD' })]; account.open = ['m1'];
    expect(render(dataRevealed([me()]))).not.toContain('PRIVATE_OLD');
  });

  it('renders the "Must Eats" header', () => {
    const html = render(dataRevealed([me()]));
    expect(html).toContain('Must Eats');
  });

  it('renders the title + lead + must-eats CTA via translations', () => {
    const html = render(dataRevealed([me()]));
    expect(html).toContain(translations.de.mustEats.teaserTitle);
    expect(html).toContain(translations.de.mustEats.teaserSub);
    expect(html).toContain(translations.de.mustEats.teaserCta);
  });

  it('offers the onboarding explainer without opening it on the home page', () => {
    const html = render(dataRevealed([me()]));
    // The trigger for the three-slide explainer renders here, so a visitor who
    // does not understand this section gets the explanation without going past
    // the CTA. The dialog itself must not render, or the home page opens with a
    // modal. Substring, not the whole string: React escapes the apostrophe in
    // "Wie funktioniert's?".
    expect(html).toContain('Wie funktioniert');
    expect(html).not.toContain('role="dialog"');
  });

  it('points the must-eats CTA at the full must-eats page', () => {
    const html = render(dataRevealed([me()]));
    expect(html).toMatch(/href="\/must-eats"/);
    expect(html).not.toContain('data-swarm');
  });

  it('locale-prefixes the must-eats CTA for en', () => {
    const html = render(dataRevealed([me()]), 'en');
    expect(html).toMatch(/href="\/en\/must-eats"/);
  });

  it('keeps the reveal deep-link and uses the canonical restaurant page', () => {
    const html = render(dataRevealed([me()]));
    expect(html).toContain('href="/map?me=m1"');
    expect(html).toContain('href="/restaurant/bar-basta"');
    expect(html).not.toContain('/map?r=');
  });

  it('defers below-fold preview downloads and reserves their dimensions', () => {
    const html = render(dataRevealed([me()]));
    expect(html).toContain('Smash Burger');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('fetchPriority="auto"');
    expect(html).toContain('width="760" height="1044"');
    expect(html).toContain('src="/api/must-eat-image/m1?v=0123456789ab&amp;w=360');
  });

  it('starts the public examples below the fold with a small preview', () => {
    const html = render(dataRevealed([me({ _id: 'mustead-main-14' })]));
    expect(html).toMatch(/must-eat-007[^"]*w=128&amp;q=80/);
    expect(html).not.toMatch(/must-eat-007[^"]*w=480/);
  });

  it('asks the image route for a card-sized variant, not the original', () => {
    const html = render(dataRevealed([me()]));
    // Each tile needs a srcset: `sanitySrcSet` returns undefined for the
    // /api/must-eat-image URLs these carry, and without one every tile would
    // download the large original into a small slot.
    expect(html).toContain('180w');
    expect(html).toContain('360w');
    expect(html).toContain('440w');
    expect(html).toContain('720w');
    expect(html).toContain('540w');
    expect(html).toContain('(max-width: 899px) min(220px, calc((91.1vw - 48px) / 3))');
  });

  it('renders nothing when no card is face-up', () => {
    // revealedMustEatIds is empty → no face-up cards → section should be empty
    expect(render(data([me()]))).toBe('');
  });

  it('shows five open cards and one covered card', () => {
    const openCards = Array.from({ length: 6 }, (_, i) => me({ _id: `open${i}`, dish: `Dish ${i}` }));
    const html = render(data([covered('hidden', 'Hidden Spot'), ...openCards], openCards.map(m => m._id)));
    expect(html.match(/data-stack-photo="open"/g)).toHaveLength(5);
    expect(html).toContain('/map?me=open4');
    expect(html).not.toContain('/map?me=open5');
    expect(html).not.toContain('Hidden Spot');
    expect(html).toContain('card-back.webp');
  });

  it('shows fewer open cards with one covered preview', () => {
    const html = render(data([me(), covered('m2', 'Ora')], ['m1']));
    expect(html.match(/data-stack-photo="open"/g)).toHaveLength(1);
    expect(html).toContain('Verdecktes Must Eat');
  });
});

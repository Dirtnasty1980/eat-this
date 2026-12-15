import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { getCatalogMessages } from '@/lib/i18n/translations';
import { NextIntlClientProvider } from 'next-intl';
import type { HomeData } from '@/lib/home/getHomeData';
import type { InitialMapData } from '@/lib/map/server-initial-map-data';

vi.mock('./HomeDistricts', () => ({ default: () => <section data-hub-districts="" /> }));
vi.mock('./HubMustEatsTeaser', () => ({ default: () => <section data-hub-musteats="" /> }));
vi.mock('./HubFragRemy', () => ({ default: () => <section data-hub-fragremy="" /> }));
vi.mock('./HubFaq', () => ({ default: () => <section data-hub-faq="" /> }));
vi.mock('./SiteFooter', () => ({ default: () => '<footer data-testid="footer"></footer>' }));
vi.mock('./HubHashScroll', () => ({ default: () => null }));
/* Das Starter-Pack-Formular bietet auch Google an und liest dafür den
   Auth-Kontext; die Seite hier rendert ohne AuthProvider. Der Mail-Weg bleibt
   echt, er kommt ohne Provider aus. */
vi.mock('@/lib/auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/AuthContext')>()),
  useAuth: () => ({
    user: null,
    loading: false,
    signInWithGoogle: async () => {},
    prepareGoogleSignIn: () => {},
  }),
}));
vi.mock('./HubHeroCopy', () => ({
  default: () => (
    <div>
      <span>Was du essen solltest.</span>
      <h1>We tell you what to eat</h1>
      <span data-href="/map">Map öffnen</span>
      <span data-href="/map">Was ist um mich?</span>
    </div>
  ),
}));
vi.mock('./HomeMapDataContext', () => ({
  HomeMapDataProvider: ({ children }: { children: ReactNode }) => children,
}));

// MapIntentLink uses useRouter from next-intl — stub it to render a plain anchor
vi.mock('./MapIntentLink', () => ({
  default: ({
    href,
    rel,
    className,
    children,
    'aria-label': ariaLabel,
  }: {
    href: string;
    rel?: string;
    className?: string;
    children?: ReactNode;
    'aria-label'?: string;
  }) => (
    <a href={href} rel={rel} className={className} aria-label={ariaLabel}>
      {children}
    </a>
  ),
}));

import HubSection from './HubSection';

const data: HomeData = {
  // MagazineGrid renders nothing on an empty list, and the order assertions
  // below need it on the page.
  magazine: [{ title: 'Zehn Teller', slug: 'zehn-teller', image: null, issue: 1, cover: null }],
};
const map = { restaurants: [], mustEats: [], revealedMustEatIds: [] } as unknown as InitialMapData;

function renderHome(locale: 'de' | 'en' = 'de') {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={getCatalogMessages(locale, 100)} timeZone="Europe/Berlin">
      <HubSection initialData={data} initialMapData={map} locale={locale} />
    </NextIntlClientProvider>
  );
}

describe('HubSection home', () => {
  it('renders the brand hero headline', () => {
    const html = renderHome();
    expect(html.toLowerCase()).toContain('we tell you');
    expect(html.toLowerCase()).toContain('what to eat');
  });

  it('renders the signed-out reference hero without a visibility gate after auth resolves', () => {
    const hero = renderHome().split('</section>')[0];
    expect(hero).not.toContain('data-guest-only');
    expect(hero).not.toContain('data-auth-only');
    expect(hero).not.toContain('Deine Map wartet');
  });

  it.each(['de', 'en'] as const)('renders each home section once in order (%s)', (locale) => {
    expect(renderHome(locale).match(/data-hub-[a-z-]+/g)).toEqual([
      'data-hub-hero',
      'data-hub-map-intro',
      'data-hub-musteats',
      'data-hub-magazine',
      'data-hub-fragremy',
      'data-hub-districts',
      'data-hub-starter',
      'data-hub-faq',
    ]);
  });

  it('sells no packs on the home page', () => {
    const html = renderHome();
    expect(html).not.toContain('/pack/');
  });

  it('hero links to the map', () => {
    const html = renderHome();
    expect(html).toContain('Map öffnen');
    expect(html).toContain('Was ist um mich?');
    expect(html).toContain('data-href="/map"');
  });

  it('wraps the page in the homeV2 class', () => {
    const html = renderHome();
    expect(html).toContain('homeV2');
  });
});

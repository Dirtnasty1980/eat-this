import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { getCatalogMessages } from '@/lib/i18n/translations';
import { NextIntlClientProvider } from 'next-intl';
import type { HomeData } from '@/lib/home/getHomeData';

vi.mock('./HomeDistricts', () => ({ default: () => <section data-hub-districts="" /> }));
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

function renderHome(locale: 'de' | 'en' = 'de') {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={getCatalogMessages(locale, 100)} timeZone="Europe/Berlin">
      <HubSection initialData={data} recommendations={[]} locale={locale} />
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

  it('hero links to the map when no public cards are available', () => {
    const hero = renderHome().split('</section>')[0];
    expect(hero).toMatch(/<a href="\/map"[^>]*>Map öffnen<\/a>/);
  });

  it('wraps the page in the homeV2 class', () => {
    const html = renderHome();
    expect(html).toContain('homeV2');
  });
});

it('embeds the static artwork and only the available local dish previews', async () => {
  const { default: previews } = await import('./heroPreviews.generated.json');
  const ids = ['mustead-main-13'];
  const recommendations = ids.map(id => ({
    id, dish: id, spot: 'Spot', mapHref: '/map?r=' + id, image: '/card.webp',
  }));
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="de" messages={getCatalogMessages('de', 100)} timeZone="Europe/Berlin">
      <HubSection initialData={data} recommendations={recommendations} locale="de" />
    </NextIntlClientProvider>
  );
  expect(html).toContain(previews['mustead-main-13']);
  expect(html).not.toContain(previews['mustead-main-14']);
  expect(html).toContain(previews.back);
  expect(html).toContain(previews.fish);
});

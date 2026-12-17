import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { InitialMustEatsData } from '@/lib/map/initial-surface-data';

// Die Galerie wird separat mit echten und verdeckten Testkarten geprüft.
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/app/components/MustEatsGallery', () => ({
  default: ({ header }: { header: React.ReactNode }) => header,
}));
vi.mock('@/app/components/SiteFooter', () => ({
  default: () => null,
}));
vi.mock('@/app/components/MustEatsOnboarding', () => ({
  default: ({ triggerLabel }: { triggerLabel: string }) => <button>{triggerLabel}</button>,
}));
vi.mock('@/app/components/MustEatsStarterButton', () => ({
  default: ({ label }: { label: string }) => <button type="button">{label}</button>,
}));

import MustEatsSection from '@/app/components/MustEatsSection';

const EMPTY: InitialMustEatsData = {
  mustEats: [],
  revealedMustEatIds: [],
};

function render(locale: 'de' | 'en' = 'de', data: InitialMustEatsData = EMPTY) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={{}}>
      <MustEatsSection initialMapData={data} locale={locale} />
    </NextIntlClientProvider>
  );
}

describe('MustEatsSection', () => {
  it('explains the cards before asking guests to sign in', () => {
    const html = render();
    expect(html).toContain('Unsere Lieblingsgerichte in Berlin als Sammelkarten.');
    expect(html).toContain('Sie zeigen dir, was du wo bestellen kannst.');
    expect(html.indexOf('So funktioniert’s')).toBeLessThan(html.indexOf('20 weitere Karten'));
    expect(html).toContain('20 weitere Karten');
    expect(html).toContain('Anmelden &amp; sammeln');
    expect(html).toContain('So funktioniert’s');
    expect(render('en')).toContain('Our favourite Berlin dishes as collectible cards.');
    expect(render('en')).toContain('Sign in &amp; collect');
  });

  it('explains the full catalogue size with both open and covered cards', () => {
    const data = {
      mustEats: ['a', 'b'].map(id => ({
        _id: id,
        restaurant: { _id: id, slug: id, name: id, lat: 0, lng: 0 },
      })),
      revealedMustEatIds: ['a'],
    };
    expect(render('de', data)).toContain('Unsere 2 Lieblingsgerichte');
    expect(render('en', data)).toContain('Our 2 favourite Berlin dishes');
  });

  it('renders the Must Eats H1', () => {
    const html = render();
    expect(html).toMatch(/<h1[^>]*>Must Eats<\/h1>/);
  });

  it('never states a Must Eat in the singular per spot', () => {
    // Ein Spot kann mehrere Must Eats haben (mustEatCountByRestaurant in
    // lib/map/server-initial-map-data.ts zählt sie hoch, der Pager blättert
    // zwischen ihnen). Die Behauptung "ein Gericht pro Spot" schleicht sich
    // leicht in die Texte ein, deshalb ein eigener Test statt einer Zeile im
    // Copy-Test.
    for (const locale of ['de', 'en'] as const) {
      const html = render(locale);
      for (const forbidden of [
        'pro Spot',
        'das eine Gericht',
        'each spot',
        'that spot',
        'the one dish',
      ]) {
        expect(html).not.toContain(forbidden);
      }
    }
  });

  it('closes with sign-up for guests and the map for accounts', () => {
    const html = render();
    const closing = html.slice(html.indexOf('<section data-guest-only'));
    const guest = closing.slice(0, closing.indexOf('data-auth-only'));
    const auth = closing.slice(closing.indexOf('data-auth-only'));

    expect(closing).toContain('Hol sie dir.');
    // Gast: das Starter Pack zuerst, die Map als zweite Antwort, keine Packs.
    expect(guest).toContain('Starter Pack');
    expect(guest).toContain('20 Karten. Der Anfang deiner Sammlung.');
    expect(guest).toContain('Weitere Karten entdeckst du vor Ort.');
    expect(guest.indexOf('>Anmelden<')).toBeLessThan(guest.indexOf('href="/map"'));
    expect(guest).not.toContain('href="/packs"');
    // Konto: die Map vorn, Booster Packs dahinter.
    expect(auth.indexOf('href="/map"')).toBeLessThan(auth.indexOf('href="/packs"'));
  });

  it('describes the growing catalogue without promising automatically opened cards', () => {
    expect(render()).toContain('Nach und nach kommen neue Gerichte dazu');
    expect(render('en')).toContain('More dishes will be added over time');
    expect(render()).not.toContain('Alle 20 Karten liegen sofort offen');
    expect(render('en')).not.toContain('All 20 cards go straight into your deck face up');
  });

  it('locale-prefixes both closing links for en', () => {
    const html = render('en');
    expect(html).toMatch(/href="\/en\/map"/);
    expect(html).toMatch(/href="\/en\/packs"/);
  });

  it('closes with the pack poster: the Starter Pack for guests, Booster Packs for accounts', () => {
    const html = render();
    const guest = html.slice(html.indexOf('<section data-guest-only'), html.indexOf('<section data-auth-only'));
    const auth = html.slice(html.indexOf('<section data-auth-only'));

    expect(guest).toContain('data-offer="starter"');
    expect(guest.match(/starter-pack-450\.webp/g)).toHaveLength(1);
    expect(guest.match(/card-back-360\.webp/g)).toHaveLength(2);
    expect(guest).not.toContain('/pics/card-back.webp');
    expect(guest).not.toContain('/pics/booster/');
    expect(auth).toContain('data-offer="booster"');
    expect(auth).not.toContain('starter-pack-front.webp');
    expect(auth.match(/\/pics\/booster\/booster_\w+\.webp/g)).toHaveLength(5);
  });
});

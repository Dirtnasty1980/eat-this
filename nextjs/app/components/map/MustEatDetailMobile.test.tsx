// @vitest-environment jsdom

import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapMustEat } from '@/lib/types';
import type { MustEatDetailState } from './useMustEatDetailState';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, string | number>) => {
    const copy: Record<string, string> = {
      mustEatAtAria: 'Must Eat bei {name}',
      backToSpot: 'Zurück zu {name}',
      proximityAway: 'Was bestellst du hier?',
      proximityHint:
        'Ein Gericht, das du probieren musst. Am Spot deckst du die Karte auf — dann gehört sie dir.',
      proximityAtSpot: 'Am Spot kannst du die Karte aufdecken.',
      proximityPacks: 'Packs ansehen',
      locationAllow: 'Standort freigeben',
      locationBlocked: 'Standort blockiert',
      proximityHere: 'Du bist da.',
      proximityTapReveal: 'Tipp drauf und sieh, was du hier bestellen musst.',
    };
    return Object.entries(values ?? {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      copy[key] ?? key
    );
  },
}));

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    lang: 'de',
    t: (key: string) =>
      ({
        'mustEats.covered': 'Verdeckt',
        'map.toSpot': 'Zum Spot',
        'map.tooFarToReveal': 'Zu weit weg',
        'map.revealHere': 'Jetzt aufdecken. Tipp auf die Karte.',
        'map.inRestaurant': 'Bei',
        'map.searchClose': 'Schließen',
      })[key] ?? key,
  }),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('./useSwipePager', () => ({ useSwipePager: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useLoginModal: () => ({ open: vi.fn() }) }));

import MustEatDetailMobile from './MustEatDetailMobile';

afterEach(cleanup);

it('zeigt den Bestelltipp erst auf der offenen Karte', () => {
  const card = { ...mustEat, dish: 'Cappuccino', orderTip: 'Mit Bananenbrot.', description: 'Kaffee' };
  const props = { mustEat: card, onClose: vi.fn(), state: makeState() };
  const { rerender } = render(<MustEatDetailMobile {...props} isUnlocked={false} />);
  expect(screen.queryByText('Mit Bananenbrot.')).toBeNull();
  rerender(<MustEatDetailMobile {...props} isUnlocked />);
  expect(screen.getByText('Mit Bananenbrot.')).toBeTruthy();
  expect(screen.queryByText('Kaffee')).toBeNull();
});

const mustEat: MapMustEat = {
  _id: 'must-eat-1',
  restaurant: {
    _id: 'restaurant-1',
    name: 'Test Spot',
    slug: 'test-spot',
    lat: 52.52,
    lng: 13.405,
  },
};

function makeState(overrides: Partial<MustEatDetailState> = {}): MustEatDetailState {
  return {
    distance: 2400,
    canUnlock: false,
    needsLocation: false,
    locationDenied: false,
    requestLocation: null,
    vibrateIntensity: 0.18,
    tapping: false,
    unlocking: false,
    unlockError: null,
    revealOrigin: null,
    revealStatus: 'pending',
    zoomRect: null,
    zoomActive: false,
    handleCardClick: vi.fn(async () => undefined),
    handleRevealDone: vi.fn(),
    handleCardZoom: vi.fn(),
    handleZoomReady: vi.fn(),
    handleZoomClose: vi.fn(),
    handleZoomExitComplete: vi.fn(),
    ...overrides,
  };
}

it('only shows a neighbouring dish in the fan after it is unlocked', () => {
  const next = { ...mustEat, _id: 'next', dish: 'Ravioli', image: '/neighbour.webp' };
  const props = { mustEat, nextMustEat: next, onClose: vi.fn(), state: makeState() };
  const { container, rerender } = render(<MustEatDetailMobile {...props} isUnlocked nextUnlocked={false} />);
  expect(container.querySelector('img[src*="neighbour"]')).toBeNull();
  expect(container.querySelector('[aria-label*="Ravioli"]')).toBeNull();
  rerender(<MustEatDetailMobile {...props} isUnlocked nextUnlocked />);
  expect(container.querySelector('img[src*="neighbour"]')?.getAttribute('aria-hidden')).toBe('true');
});

describe('MustEatDetailMobile guest pitch', () => {
  /* Ohne Konto ist die verdeckte Karte keine Aufgabe, sondern das Angebot:
     Starter Pack, zwanzig Must Eats, diese dabei. Standort-Logik und
     Näherungs-Hinweis haben hier nichts verloren: Ein Gast hat kein Deck, in
     das die Karte könnte. */
  it('reads like any covered card, asks no location, and names the tap as the way in', () => {
    const handleCardClick = vi.fn(async () => undefined);
    render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={vi.fn()}
        state={makeState({ needsLocation: true, requestLocation: vi.fn(), handleCardClick })}
        guest
      />
    );

    /* In der Karte steht nichts vom Anmelden — sie liest sich wie jede
       verdeckte Karte; das Formular oeffnet erst der Tipp (MustEatDetail). */
    expect(screen.getByText('Was bestellst du hier?')).toBeTruthy();
    expect(screen.queryByText('Standort freigeben')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Packs ansehen' })).toBeNull();

    /* Der Kartentipp ist der Weg zum Formular — und so heisst er auch fuers
       Screenreader-Ohr („Anmelden", map.starterCta), nicht „Standort
       freigeben". */
    fireEvent.click(screen.getByRole('button', { name: 'starterCta' }));
    expect(handleCardClick).toHaveBeenCalledTimes(1);
  });

  /* Was eine verdeckte Karte ist, erklären die Folien der Must-Eats-Seite,
     geöffnet über den Knopf unter der Karte, nie von selbst. */
  describe('explainer', () => {
    const onboardingData = {
      mustEats: [{ ...mustEat, _id: 'open-1', dish: 'Klopse', image: '/open.webp' }],
      revealedMustEatIds: ['open-1'],
    };

    it('opens the Must Eats slides from the button, never by itself', () => {
      render(
        <MustEatDetailMobile
          mustEat={mustEat}
          isUnlocked={false}
          onClose={vi.fn()}
          state={makeState({ needsLocation: true })}
          guest
          onboardingData={onboardingData}
        />
      );
      expect(screen.queryByRole('dialog', { name: 'mustEats.howItWorks' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /mustEats\.howItWorks/ }));
      expect(screen.getByRole('dialog', { name: 'mustEats.howItWorks' })).toBeTruthy();
    });

    it('explains nothing to a signed-in reader or on an open card', () => {
      const { rerender } = render(
        <MustEatDetailMobile
          mustEat={mustEat}
          isUnlocked={false}
          onClose={vi.fn()}
          state={makeState()}
          onboardingData={onboardingData}
        />
      );
      expect(screen.queryByText('mustEats.howItWorks')).toBeNull();
      rerender(
        <MustEatDetailMobile
          mustEat={{ ...mustEat, dish: 'Klopse', image: '/x.webp' }}
          isUnlocked
          onClose={vi.fn()}
          state={makeState()}
          guest
          onboardingData={onboardingData}
        />
      );
      expect(screen.queryByText('mustEats.howItWorks')).toBeNull();
    });
  });

  /* Mit Konto aendert sich nichts. */
  it('keeps the location chip for a signed-in reader', () => {
    const { container } = render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={vi.fn()}
        state={makeState({ needsLocation: true, requestLocation: vi.fn() })}
      />
    );

    expect(container.querySelector('[data-location-needed]')).not.toBeNull();
    expect(screen.queryByLabelText('starterCta')).toBeNull();
  });
});

describe('MustEatDetailMobile proximity states', () => {
  it('explains collecting only on the first covered card for signed-in visitors', () => {
    localStorage.removeItem('et:me-collect-hint');
    const props = { mustEat, onClose: vi.fn(), state: makeState(), showCollectHint: true };
    const { rerender } = render(<MustEatDetailMobile {...props} isUnlocked={false} guest />);
    expect(screen.queryByText('collectAtSpot')).toBeNull();
    rerender(<MustEatDetailMobile {...props} isUnlocked />);
    expect(screen.queryByText('collectAtSpot')).toBeNull();
    rerender(<MustEatDetailMobile {...props} isUnlocked={false} />);
    expect(screen.getByText('collectAtSpot')).toBeTruthy();
    rerender(<MustEatDetailMobile {...props} isUnlocked={false} state={makeState({ canUnlock: true })} />);
    expect(screen.getByText('collectHere')).toBeTruthy();
    rerender(<MustEatDetailMobile {...props} isUnlocked={false} mustEat={{...mustEat, _id: 'second'}} />);
    expect(screen.queryByText('collectAtSpot')).toBeNull();
    expect(screen.getByText('Was bestellst du hier?')).toBeTruthy();
    localStorage.removeItem('et:me-collect-hint');
  });

  it('shows the on-site reveal first and offers packs separately at a known distance', () => {
    const { container } = render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={vi.fn()}
        state={makeState()}
      />
    );

    expect(screen.getByText('Was bestellst du hier?')).toBeTruthy();
    const hint = screen.getByText('Am Spot kannst du die Karte aufdecken.');
    const packs = screen.getByRole('link', { name: 'Packs ansehen' });
    expect(packs.getAttribute('href')).toBe('/packs');
    expect(hint.compareDocumentPosition(packs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(packs.closest('[role="status"]')).toBeNull();
    // No figure anywhere in the block: the radius made it read as arithmetic,
    // and the remaining distance made the spot look far and like hard work.
    expect(container.textContent).not.toMatch(/50\s?m/);
    expect(container.textContent).not.toMatch(/2,4\s?km/);
  });

  /* Without a fix the card names the actual blocker instead of guessing a
     distance ("come within 50 m" is wrong for anyone already standing in the
     doorway) — and not IN the dish line: "Wo bist du?" in dish size reads like
     a dish. The dish line keeps saying what is under the card; the location is
     its own chip below, and that chip is the button that asks. */
  it('asks for the location in a chip under the dish line when there is no fix', () => {
    const requestLocation = vi.fn();
    const { container } = render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={vi.fn()}
        state={makeState({ distance: null, needsLocation: true, requestLocation })}
      />
    );

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Was bestellst du hier?');
    expect(screen.queryByText('Wo bist du?')).toBeNull();
    expect(screen.queryByText(/Komm auf/)).toBeNull();
    // One step per state: no fix means the copy line carries only the chip —
    // the sentence about the prize waits for the state that can promise it.
    expect(screen.queryByText(/Ein Gericht, das du probieren musst/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Packs ansehen' })).toBeNull();

    const chip = container.querySelector('[data-location-needed]');
    expect(chip?.getAttribute('data-location-needed')).toBe('ask');
    const chipButton = chip?.querySelector('button');
    expect(chipButton?.textContent).toBe('Standort freigeben');
    fireEvent.click(chipButton!);
    expect(requestLocation).toHaveBeenCalledOnce();

    // The accessible name is all a screen reader gets, and the tap it labels
    // opens the permission prompt — "Zu weit weg" would be a lie there.
    expect(screen.getByLabelText('Standort freigeben')).toBeTruthy();
    expect(screen.queryByLabelText('Zu weit weg')).toBeNull();
  });

  /* A denial cannot be re-asked from the page — and it is not a state of the
     card either: visibly the card reads like any covered card, and the tap
     raises the same notice the map and the home page show (see
     MustEatDetail.handleLocationBlocked). Only the accessible name still
     says why the tap will not reveal anything. */
  it('reads like a plain covered card once the permission was denied', () => {
    const { container } = render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={vi.fn()}
        state={makeState({
          distance: null,
          needsLocation: true,
          locationDenied: true,
        })}
      />
    );

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Was bestellst du hier?');
    expect(screen.getByText(/Ein Gericht, das du probieren musst/)).toBeTruthy();
    expect(screen.queryByText('Standort blockiert')).toBeNull();
    expect(screen.queryByText('Standort freigeben')).toBeNull();
    expect(container.querySelector('[data-location-needed]')).toBeNull();
    expect(screen.getByLabelText('Standort blockiert')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Packs ansehen' })).toBeNull();
  });

  /* Ein Wort bricht nicht: ein langes Versalwort wie „RINDERGULASCH" muss die
     Größenstufe auch dann senken, wenn der Name insgesamt kurz ist. */
  it('drops a size step for a long single word even when the name is short overall', () => {
    render(
      <MustEatDetailMobile
        mustEat={{ ...mustEat, dish: 'Rindergulasch mit Knödel', image: '/card.webp' }}
        isUnlocked
        onClose={vi.fn()}
        state={makeState()}
      />
    );

    expect(screen.getByRole('heading', { level: 2 }).className).toMatch(/fdNameLong/);
  });

  /* Die ganze Restaurant-Zeile ist der Weg zum Spot; so behält die Namensspalte
     ihre volle Breite. Fürs Ohr bleibt der Knopf, was er war. */
  it('keeps closing the stack separate from visiting the visible restaurant', () => {
    const onClose = vi.fn();
    const onViewRestaurant = vi.fn();
    render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={onClose}
        returnSpot="Gazzo"
        onViewRestaurant={onViewRestaurant}
        state={makeState()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Zurück zu Gazzo' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onViewRestaurant).not.toHaveBeenCalled();
    const row = screen.getByRole('button', { name: 'Bei Test Spot' });
    expect(row.textContent).toContain('Test Spot');
    fireEvent.click(row);
    expect(onViewRestaurant).toHaveBeenCalledOnce();
  });

  /* Auf dem Telefon gibt es keine Pfeile — der Zählstand hinter dem Kicker ist
     das Zeichen, dass der Stapel weitergeht. */
  it('shows the position in the stack behind the kicker', () => {
    render(
      <MustEatDetailMobile
        mustEat={{ ...mustEat, restaurant: { ...mustEat.restaurant, district: 'Neukölln' } }}
        isUnlocked={false}
        onClose={vi.fn()}
        position={{ index: 3, count: 25 }}
        state={makeState()}
      />
    );

    expect(screen.getByText('3 / 25')).toBeTruthy();
    expect(screen.getByText(/Must Eat · Neukölln/)).toBeTruthy();
  });

  it('hides the covered card while the zoom is open so the clone never doubles it', () => {
    const { container } = render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={vi.fn()}
        state={makeState({ zoomActive: true })}
      />
    );

    const card = container.querySelector<HTMLElement>('[data-detail-hero] button');
    expect(card?.style.visibility).toBe('hidden');
  });

  it('switches to a strong reveal-now state inside the unlock radius', () => {
    const { container } = render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked={false}
        onClose={vi.fn()}
        state={makeState({
          distance: 42,
          canUnlock: true,
          vibrateIntensity: 0.92,
        })}
      />
    );

    expect(screen.getByText('Du bist da.')).toBeTruthy();
    expect(screen.getByText('Tipp drauf und sieh, was du hier bestellen musst.')).toBeTruthy();
    expect(container.querySelector('[data-reveal-ready]')).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Packs ansehen' })).toBeNull();
  });

  it('keeps the pack offer hidden once the card is open under a reveal transition', () => {
    render(
      <MustEatDetailMobile
        mustEat={mustEat}
        isUnlocked
        onClose={vi.fn()}
        state={makeState({ revealOrigin: {} as DOMRect })}
      />
    );

    expect(screen.queryByRole('link', { name: 'Packs ansehen' })).toBeNull();
  });

  /* Nach der Beute schließt sich die Bühne um die heimkehrende Karte. Das Sheet
     darunter trägt dann schon das Gericht: kein „Du bist da." beim Heimflug,
     kein Einblenden nach der Landung. */
  it('stands open under the reveal stage once the stage covers the sheet', () => {
    const revealed: MapMustEat = {
      ...mustEat,
      dish: 'Rinder Schaufel',
      image: '/card.webp',
      description: 'Zwölf Stunden geschmort.',
    };
    const reveal = makeState({ canUnlock: true, revealOrigin: {} as DOMRect });
    const { rerender } = render(
      <MustEatDetailMobile mustEat={revealed} isUnlocked onClose={vi.fn()} state={reveal} />
    );
    // Die Iris geht noch auf: nichts verraten, was außerhalb von ihr steht.
    expect(screen.queryByText('Rinder Schaufel')).toBeNull();
    expect(screen.getByText('Du bist da.')).toBeTruthy();

    rerender(
      <MustEatDetailMobile
        mustEat={revealed}
        isUnlocked
        revealCovered
        onClose={vi.fn()}
        state={reveal}
      />
    );
    expect(screen.getByText('Rinder Schaufel')).toBeTruthy();
    expect(screen.getByText('Zwölf Stunden geschmort.')).toBeTruthy();
    expect(screen.queryByText('Du bist da.')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Packs ansehen' })).toBeNull();
  });
});

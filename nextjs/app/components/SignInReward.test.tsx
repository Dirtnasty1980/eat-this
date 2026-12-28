// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

/* Exercise the real arrival event and the user-controlled introduction. */
vi.mock('next-intl', () => ({
  useLocale: () => 'de',
  useTranslations: () => (key: string) =>
    ({ avatarChoice1: 'Spot Scout', avatarChoice2: 'Spice Diva', avatarChoice3: 'Chef Slice' })[
      key
    ] ?? key,
}));
const session = vi.hoisted(() => ({ pathname: '/', ready: Promise.resolve() }));
vi.mock('@/lib/auth/AuthContext', () => ({ waitForImageSessionSync: () => session.ready }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => session.pathname,
  Link: ({
    children,
    href,
    onClick,
  }: {
    children: React.ReactNode;
    href: string;
    onClick: () => void;
  }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick();
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock('next/image', () => ({
  default: () => null,
}));
vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({ lang: 'de', t: (key: string) => key }),
}));

/* Ob die Identitaetsseite kommt, fragt die Tour bei Firebase — hier gesteuert. */
const identityStep = vi.hoisted(() => ({
  identityStepPrefill: vi.fn(),
  saveIdentity: vi.fn(),
}));
vi.mock('@/lib/auth/identityStep', () => identityStep);

import SignInReward from './SignInReward';

// These cases exercise the ready surface; loading-boundary behavior is checked separately.
beforeAll(async () => {
  await import('./SignInRewardPanel');
});
import { announceStarterPackGranted } from '@/lib/auth/signInArrival';

/* Das Modul haelt seinen Zustand pro Seitenleben — zwischen zwei Faellen muss
   es frisch sein, sonst liegt im zweiten Fall noch die Meldung des ersten. */
async function freshModule() {
  vi.resetModules();
  return import('@/lib/auth/signInArrival');
}

beforeEach(() => {
  session.pathname = '/';
  session.ready = Promise.resolve();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.useFakeTimers();
  identityStep.identityStepPrefill.mockReset().mockResolvedValue(null);
  identityStep.saveIdentity.mockReset().mockResolvedValue(undefined);
});

/* Die Tour geht erst auf, wenn feststeht, ob sie nach Name und Charakter
   fragt — das ist ein Promise, also asynchron warten. */
async function arrive() {
  await act(async () =>
    announceStarterPackGranted(['a', 'b', 'c'], { a: 'Pizza, Roma', b: 'Sushi, Maki' })
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Ankunft nach der Anmeldung', () => {
  it('lädt Karten erst mit der Bild-Sitzung und schließt im Profil ohne erneute Navigation', async () => {
    let finish!: () => void;
    session.ready = new Promise<void>((resolve) => { finish = resolve; });
    session.pathname = '/profile';
    render(<SignInReward />);
    await arrive();
    expect(screen.getByRole('button', { name: 'Direkt ins Deck' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pack öffnen' }));
    const face = screen.getByRole('button', { name: 'Vergrößern' }).querySelector('img')!;
    expect(face.src).toContain('card-back');
    await act(async () => finish());
    expect(face.src).toContain('/api/must-eat-image/a?w=540');
    fireEvent.click(screen.getByRole('button', { name: 'Mein Deck' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('behält das Pack bis zum Öffnen und zeigt sofort die eigenen Karten und beide Wege', async () => {
    render(<SignInReward />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await arrive();
    act(() => void vi.advanceTimersByTime(60000));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Dein Starter Pack.');
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Pack öffnen' }));
    expect(screen.queryByText(/1 von/)).toBeNull();
    expect(screen.getByText(/Deine Karten sind im Deck/).textContent).toContain(
      'Auf der Map findest du die Spots dazu.'
    );
    const card = () => screen.getByRole('button', { name: 'Vergrößern' });
    expect(card().querySelector('img')?.src).toContain('/api/must-eat-image/a?w=540');
    fireEvent.click(screen.getByRole('button', { name: 'Nächste Karte' }));
    expect(card().querySelector('img')?.src).toContain('/api/must-eat-image/b?w=540');
    expect(document.getElementById(card().getAttribute('aria-describedby')!)?.textContent).toBe(
      'Sushi, Maki'
    );
    fireEvent.keyDown(card(), { key: 'ArrowLeft' });
    fireEvent.click(card());
    fireEvent.keyDown(screen.getByRole('button', { name: 'Verkleinern' }), { key: 'Escape' });
    expect(card().querySelector('img')?.src).toContain('/api/must-eat-image/a?w=540');
    expect(screen.getByRole('link', { name: 'Mein Deck' }).getAttribute('href')).toBe('/profile');
    fireEvent.click(screen.getByRole('link', { name: 'Map öffnen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).not.toBe('hidden');
  });
  it('zeigt auch eine einzelne vergebene Karte ohne Verzögerung', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    render(<SignInReward />);
    await act(async () => announceStarterPackGranted(['wanted']));
    fireEvent.click(screen.getByRole('button', { name: 'Pack öffnen' }));
    expect(screen.getByText('1 neues Must Eat.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Vergrößern' })).toBeTruthy();
    expect(screen.getByText(/Deine Karte ist im Deck/).textContent).toContain(
      'Auf der Map findest du den Spot dazu.'
    );
    expect(screen.queryByRole('button', { name: 'Nächste Karte' })).toBeNull();
  });
  /* Hinter der Tour wechselt die Seite ins Profil; das soll man erst danach
     sehen. */
  it('verdeckt das Profil während der Namensabfrage ohne sichtbaren Ladetext', async () => {
    let answer: (prefill: null) => void = () => {};
    identityStep.identityStepPrefill.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<SignInReward />);
    await arrive();
    expect(screen.getByRole('dialog').getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('dialog', { name: 'Dein Einstieg in Eat This' }).textContent).toBe('');

    await act(async () => answer(null));
    expect(screen.getByRole('dialog').dataset.step).toBe('pack');
  });

  it('laesst sich vorher wegklicken', async () => {
    render(<SignInReward />);
    await arrive();
    fireEvent.click(screen.getByRole('link', { name: 'Direkt ins Deck' }));
    act(() => void vi.advanceTimersByTime(240));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Dein Sammelalbum. — fuer jedes Konto ohne Charakter, Magic-Link wie Google', () => {
  it('lässt nur die Personalisierung aus und verwirft den Entwurf', async () => {
    identityStep.identityStepPrefill.mockResolvedValue({ name: '' });
    render(<SignInReward />);
    await arrive();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Alex' } });
    fireEvent.click(screen.getByRole('button', { name: 'Später einrichten' }));
    expect(identityStep.saveIdentity).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').dataset.step).toBe('pack');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Dein Starter Pack.');
  });

  it('fragt zuerst nach Name und Charakter, speichert und oeffnet dann das Pack', async () => {
    identityStep.identityStepPrefill.mockResolvedValue({ name: 'Alex' });
    render(<SignInReward />);
    await arrive();

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Dein Sammelalbum.');

    const name = screen.getByLabelText('Wie heißt du?') as HTMLInputElement;
    expect(name.value).toBe('Alex');

    fireEvent.click(screen.getByRole('radio', { name: 'Chef Slice' }));
    expect(screen.getByRole('radio', { name: 'Chef Slice' }).getAttribute('aria-checked')).toBe(
      'true'
    );
    fireEvent.change(name, { target: { value: '  Alexa ' } });
    await act(
      async () => void fireEvent.click(screen.getByRole('button', { name: 'Zum Starter Pack' }))
    );

    expect(identityStep.saveIdentity).toHaveBeenCalledWith('Alexa', 3);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Alexa');
  });

  it('wählt den Charakter per Tastatur und hält nur die Auswahl in der Tab-Reihenfolge', async () => {
    identityStep.identityStepPrefill.mockResolvedValue({ name: 'Alex' });
    render(<SignInReward />);
    await arrive();
    const selected = screen.getByRole('radio', { name: 'Spice Diva' });
    selected.focus();
    fireEvent.keyDown(selected, { key: 'ArrowRight' });
    const next = screen.getByRole('radio', { name: 'Chef Slice' });
    expect(document.activeElement).toBe(next);
    expect(next.getAttribute('aria-checked')).toBe('true');
    expect(next.tabIndex).toBe(0);
    expect(selected.tabIndex).toBe(-1);
    fireEvent.keyDown(next, { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Spot Scout' }));
  });

  it('startet beim Magic-Link leer und laesst ohne Namen nicht weiter', async () => {
    identityStep.identityStepPrefill.mockResolvedValue({ name: '' });
    render(<SignInReward />);
    await arrive();
    expect(
      (screen.getByRole('button', { name: 'Zum Starter Pack' }) as HTMLButtonElement).disabled
    ).toBe(true);
  });

  it('bleibt auf der Seite und sagt es, wenn das Speichern scheitert', async () => {
    identityStep.identityStepPrefill.mockResolvedValue({ name: 'Alex' });
    identityStep.saveIdentity.mockRejectedValue(new Error('offline'));
    render(<SignInReward />);
    await arrive();
    await act(
      async () => void fireEvent.click(screen.getByRole('button', { name: 'Zum Starter Pack' }))
    );

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Dein Sammelalbum.');
    expect(screen.getByRole('alert').textContent).toMatch(/schiefgelaufen/);
  });

  it('laeuft ohne die Seite, wenn die Abfrage scheitert', async () => {
    identityStep.identityStepPrefill.mockRejectedValue(new Error('offline'));
    render(<SignInReward />);
    await arrive();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Dein Starter Pack.');
  });
});

describe('Meldung der Vergabe', () => {
  it('verliert die Meldung nicht, wenn sie vor dem ersten Zuhoerer kommt', async () => {
    const arrival = await freshModule();
    arrival.announceStarterPackGranted();

    const seen = vi.fn();
    arrival.subscribeStarterPackGranted(seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('reicht die offenen Karten auch an einen spaeten Zuhoerer weiter', async () => {
    const arrival = await freshModule();
    arrival.announceStarterPackGranted(['a', 'b']);
    const seen = vi.fn();
    arrival.subscribeStarterPackGranted(seen);
    expect(seen).toHaveBeenCalledWith(['a', 'b'], {}, undefined);
  });
});

describe('Ob die Tour kommt', () => {
  it('kennt die Antwort auch, wenn sie vor der Frage kam', async () => {
    const arrival = await freshModule();
    arrival.settleArrival('u1', true);
    await expect(arrival.arrivalDecided('u1')).resolves.toBe(true);
  });

  it('liest eine Antwort nur einmal — die naechste Anmeldung wartet auf ihre eigene', async () => {
    const arrival = await freshModule();
    arrival.settleArrival('u1', true);
    await arrival.arrivalDecided('u1');
    const answer = vi.fn();
    void arrival.arrivalDecided('u1').then(answer);
    await act(async () => {});
    expect(answer).not.toHaveBeenCalled();
  });

  it('wartet auf die Antwort fuer genau dieses Konto', async () => {
    const arrival = await freshModule();
    const answer = vi.fn();
    void arrival.arrivalDecided('u1').then(answer);
    arrival.settleArrival('u2', true);
    await act(async () => {});
    expect(answer).not.toHaveBeenCalled();
    arrival.settleArrival('u1', false);
    await act(async () => {});
    expect(answer).toHaveBeenCalledWith(false);
  });

  it('gibt auf, wenn der Server haengt — ohne Tour', async () => {
    const arrival = await freshModule();
    const answer = vi.fn();
    void arrival.arrivalDecided('u1').then(answer);
    await act(async () => void vi.advanceTimersByTime(8000));
    expect(answer).toHaveBeenCalledWith(false);
  });
});

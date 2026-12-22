// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { User } from 'firebase/auth';

/* vi.mock-Factories laufen vor allem anderen — die Doubles müssen deshalb
   durch vi.hoisted. */
const mocks = vi.hoisted(() => ({
  getRedirectResult: vi.fn(),
  subscribe: vi.fn(),
  captureException: vi.fn(),
  /** Der Rückruf, den AuthProvider bei onIdTokenChanged hinterlegt. */
  emitIdToken: null as null | ((user: User | null) => void),
}));

vi.mock('firebase/auth', () => ({
  browserPopupRedirectResolver: {},
  getRedirectResult: mocks.getRedirectResult,
  getAdditionalUserInfo: vi.fn(() => ({ isNewUser: false })),
  onIdTokenChanged: (_auth: unknown, cb: (user: User | null) => void) => {
    mocks.subscribe();
    mocks.emitIdToken = cb;
    return () => {};
  },
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  GoogleAuthProvider: class {
    setCustomParameters() {}
  },
  signOut: vi.fn(),
  updateProfile: vi.fn(),
}));
vi.mock('@/lib/firebase/config', () => ({ auth: {} }));
vi.mock('@/lib/sentry/client-reporting', () => ({
  captureException: mocks.captureException,
  captureMessage: vi.fn(),
}));
vi.mock('@/lib/map/map-data-cache', () => ({
  clearMapDataCaches: vi.fn(),
  reconcileMapDataCacheIdentity: vi.fn(),
}));
vi.mock('./googlePopupWarmup', () => ({ warmGooglePopup: vi.fn() }));

import { AuthProvider, useAuth } from './AuthContext';
import { SIGNED_IN_EVENT } from './afterSignIn';
import { auth } from '@/lib/firebase/config';
import { signOut, updateProfile } from 'firebase/auth';

const signedIn = {
  uid: 'u-1',
  displayName: 'Lukas',
  getIdToken: vi.fn().mockResolvedValue('id-token'),
} as unknown as User;

/** Sammelt die Aufrufe an /api/auth/premium-access nach Methode. */
function stubPremiumAccess(outcomes: ('ok' | 'fail')[], { admin = false } = {}) {
  const calls: string[] = [];
  const queue = [...outcomes];
  const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(method);
    // DELETE ist der Aufräum-Versuch, nicht der Sync — er hat seine eigene
    // Antwort und darf die Reihenfolge der Sync-Versuche nicht verbrauchen.
    if (method === 'DELETE') return Promise.resolve({ ok: true } as Response);
    const next = queue.shift() ?? 'ok';
    if (next === 'fail') return Promise.reject(new Error('network blip'));
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ ok: true, admin }),
    } as unknown as Response);
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return { calls, fetchMock };
}

async function mountAuth() {
  const previous = mocks.emitIdToken;
  const hook = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => {
    expect(mocks.emitIdToken).toBeTypeOf('function');
    expect(mocks.emitIdToken).not.toBe(previous);
  });
  return hook;
}

describe('AuthContext — Sync der Bild-Sitzung', () => {
  it('preserves SDK prototype methods and updates consumers after a name change', async () => {
    class SdkUser {
      uid = 'u-1';
      displayName = 'Lukas';
      async getIdToken() { return 'id-token'; }
    }
    const sdkUser = new SdkUser() as User;
    Object.assign(auth, { currentUser: sdkUser });
    vi.mocked(updateProfile).mockImplementationOnce(async (_user, profile) => {
      Object.assign(sdkUser, { displayName: profile.displayName ?? null });
    });
    stubPremiumAccess(['ok']);
    const { result } = await mountAuth();
    await act(async () => { mocks.emitIdToken!(sdkUser); });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.updateDisplayName('Neuer Name'); });
    expect(result.current.user).toBe(sdkUser);
    expect(result.current.user?.displayName).toBe('Neuer Name');
    await expect(result.current.user?.getIdToken()).resolves.toBe('id-token');
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.emitIdToken = null;
    mocks.getRedirectResult.mockResolvedValue(null);
  });

  it.each(['online', SIGNED_IN_EVENT])('recovers the token listener once on %s after two failures', async (event) => {
    const offline = () => { throw new Error('offline'); };
    mocks.subscribe.mockImplementationOnce(offline).mockImplementationOnce(offline);
    stubPremiumAccess(['ok']);
    const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.loading).toBe(false), { timeout: 2500 });
    expect(mocks.subscribe).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event(event));
    window.dispatchEvent(new Event(event));
    await waitFor(() => expect(mocks.emitIdToken).toBeTypeOf('function'));
    await act(async () => { mocks.emitIdToken!(signedIn); });
    await waitFor(() => expect(result.current.user?.uid).toBe(signedIn.uid));
    expect(mocks.subscribe).toHaveBeenCalledTimes(3);
    unmount();
  });

  /* Der Aufruf fällt typischerweise genau dann aus, wenn er am wichtigsten
     ist: direkt nach dem Magic-Link-Redirect. Ein einzelner Aussetzer darf
     keine Anmeldung kosten. */
  it('wiederholt den Sync einmal und meldet den Aussetzer nicht', async () => {
    const { calls } = stubPremiumAccess(['fail', 'ok']);
    const { result } = await mountAuth();

    await act(async () => {
      mocks.emitIdToken!(signedIn);
    });

    await waitFor(() => expect(result.current.user).toBe(signedIn));
    expect(result.current.loading).toBe(false);
    expect(calls.filter((m) => m === 'POST')).toHaveLength(2);
    expect(mocks.captureException).not.toHaveBeenCalled();
  });

  /* Der Kern der Sache: Die Bild-Sitzung ist ein Nebenaufruf. Ein Fehlschlag
     dort darf den Nutzer nicht auf null setzen; sonst zeigte die App „nicht
     angemeldet", während Firebase die Sitzung hält, bis zum Token-Refresh eine
     Stunde später. */
  it('behält den angemeldeten Zustand, wenn auch der zweite Versuch scheitert', async () => {
    const { calls } = stubPremiumAccess(['fail', 'fail']);
    const { result } = await mountAuth();

    await act(async () => {
      mocks.emitIdToken!(signedIn);
    });

    await waitFor(() => expect(result.current.user).toBe(signedIn));
    expect(result.current.loading).toBe(false);
    expect(calls.filter((m) => m === 'POST')).toHaveLength(2);
    // Die Sitzung des vorigen Kontos bleibt trotzdem nicht stehen.
    expect(calls).toContain('DELETE');
  });

  it('meldet den Fehlschlag an Sentry, statt ihn zu verschlucken', async () => {
    stubPremiumAccess(['fail', 'fail']);
    const { result } = await mountAuth();

    await act(async () => {
      mocks.emitIdToken!(signedIn);
    });

    await waitFor(() => expect(mocks.captureException).toHaveBeenCalled());
    const [, options] = mocks.captureException.mock.calls[0];
    expect(options.tags.auth_flow).toBe('premium_access_sync');
    expect(options.tags.auth_sync_target).toBe('signed_in');
    /* Die Meldung geht raus, BEVOR der Nutzer gesetzt wird — dazwischen liegen
       das Aufräum-DELETE, der Render und der passive Effekt, in dem renderHook
       `result.current` erst schreibt. Der Retry (600 ms) wird zudem im selben
       Takt fällig wie der zwölfte 50-ms-Tick von waitFor: landen beide in einer
       Timer-Phase, kehrt waitFor zurück, ehe der Effekt gelaufen ist. Also auf
       den Nutzer warten, nicht ihn ablesen. */
    await waitFor(() => expect(result.current.user).toBe(signedIn));
  });

  it('bleibt abgemeldet, wenn das Abmelden selbst den Sync verliert', async () => {
    // Beim Abmelden ist der Sync ein DELETE — hier scheitert also genau der.
    const fetchMock = vi.fn(() => Promise.reject(new Error('offline')));
    global.fetch = fetchMock as unknown as typeof fetch;
    const { result } = await mountAuth();

    await act(async () => {
      mocks.emitIdToken!(null);
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    await waitFor(() => expect(mocks.captureException).toHaveBeenCalled());
    expect(mocks.captureException.mock.calls[0][1].tags.auth_sync_target).toBe('signed_out');
  });
});

describe('AuthContext — Admin-Kennung aus dem Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.emitIdToken = null;
    mocks.getRedirectResult.mockResolvedValue(null);
  });

  /* Die Admin-Liste kennt nur der Server. Der Sync meldet sie mit, damit der
     Burger den Stats-Eingang zeigen kann — geschützt wird /admin trotzdem
     serverseitig. */
  it('übernimmt admin: true aus der Antwort', async () => {
    stubPremiumAccess(['ok'], { admin: true });
    const { result } = await mountAuth();

    await act(async () => {
      mocks.emitIdToken!(signedIn);
    });

    await waitFor(() => expect(result.current.user).toBe(signedIn));
    expect(result.current.isAdmin).toBe(true);
  });

  it('ist kein Admin, wenn der Sync scheitert', async () => {
    stubPremiumAccess(['fail', 'fail'], { admin: true });
    const { result } = await mountAuth();

    await act(async () => {
      mocks.emitIdToken!(signedIn);
    });

    await waitFor(() => expect(result.current.user).toBe(signedIn));
    expect(result.current.isAdmin).toBe(false);
  });

  it('verliert die Kennung beim Abmelden', async () => {
    stubPremiumAccess(['ok'], { admin: true });
    const { result } = await mountAuth();

    await act(async () => {
      mocks.emitIdToken!(signedIn);
    });
    await waitFor(() => expect(result.current.isAdmin).toBe(true));

    await act(async () => {
      mocks.emitIdToken!(null);
    });
    await waitFor(() => expect(result.current.user).toBeNull());
    expect(result.current.isAdmin).toBe(false);
  });
});

describe('session mutation ordering', () => {
  it('finishes an in-flight cookie response before logout deletes it', async () => {
    vi.clearAllMocks();
    mocks.getRedirectResult.mockResolvedValue(null);
    let cookie: string | null = null;
    let release: (() => void) | undefined;
    global.fetch = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST')
        return new Promise<Response>((resolve) => {
          release = () => {
            cookie = 'old-session';
            resolve({ ok: true, json: async () => ({ admin: false }) } as Response);
          };
        });
      cookie = null;
      return Promise.resolve({ ok: true } as Response);
    }) as typeof fetch;
    const { result, unmount } = await mountAuth();
    await act(async () => {
      mocks.emitIdToken!(signedIn);
    });
    await waitFor(() => expect(release).toBeTypeOf('function'));
    let logout!: Promise<void>;
    act(() => {
      logout = result.current.signOut();
    });
    // Another token refresh during logout must not enqueue another POST.
    act(() => {
      mocks.emitIdToken!(signedIn);
    });
    await act(async () => {
      release!();
      await logout;
      mocks.emitIdToken!(null);
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(cookie).toBeNull();
    expect(result.current.user).toBeNull();
    const methods = vi.mocked(fetch).mock.calls.map(([, init]) => init?.method);
    expect(methods.filter((method) => method === 'POST')).toHaveLength(1);
    expect(methods.at(-1)).toBe('DELETE');
    unmount();
  });
});

it('keeps logout suppression when the provider remounts', async () => {
  vi.clearAllMocks();
  mocks.getRedirectResult.mockResolvedValue(null);
  let release!: () => void;
  let cookie: string | null = null;
  global.fetch = vi.fn((_url: string, init?: RequestInit) => {
    if (init?.method === 'POST')
      return new Promise<Response>((resolve) => {
        release = () => {
          cookie = 'old-session';
          resolve({ ok: true, json: async () => ({}) } as Response);
        };
      });
    cookie = null;
    return Promise.resolve({ ok: true } as Response);
  }) as typeof fetch;
  const original = await mountAuth();
  await act(async () => {
    mocks.emitIdToken!(signedIn);
  });
  await waitFor(() => expect(release).toBeTypeOf('function'));
  let logout!: Promise<void>;
  act(() => {
    logout = original.result.current.signOut();
  });
  original.unmount();
  const replacement = await mountAuth();
  await act(async () => {
    mocks.emitIdToken!(signedIn);
  });
  await act(async () => {
    release();
    await logout;
    mocks.emitIdToken!(null);
  });
  await waitFor(() => expect(replacement.result.current.loading).toBe(false));
  expect(cookie).toBeNull();
  expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  replacement.unmount();
});

it('keeps cookie cleanup alive when the visitor navigates away', async () => {
  const { fetchMock } = stubPremiumAccess([]);
  const { result, unmount } = await mountAuth();
  await act(async () => { mocks.emitIdToken!(null); });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(fetchMock).toHaveBeenCalledWith('/api/auth/premium-access', {
    method: 'DELETE', keepalive: true,
  });
  unmount();
});

it.each([404, 405])('clears the session via POST when the keepalive DELETE gets a %i', async (status) => {
  vi.clearAllMocks();
  mocks.getRedirectResult.mockResolvedValue(null);
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  global.fetch = fetchMock as typeof fetch;
  const { result } = await mountAuth();

  await act(async () => { mocks.emitIdToken!(null); });
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/premium-access', {
    method: 'POST',
    redirect: 'error',
    headers: { 'X-EatThis-Action': 'clear-premium-access' },
  });
  expect(mocks.captureException).not.toHaveBeenCalled();
});

it('keeps Firebase signed in if the cleanup fallback also fails', async () => {
  vi.clearAllMocks();
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  global.fetch = fetchMock as typeof fetch;
  const { result, unmount } = await mountAuth();

  await expect(result.current.signOut()).rejects.toThrow('Failed to clear premium access (HTTP 503)');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(signOut).not.toHaveBeenCalled();
  unmount();
});

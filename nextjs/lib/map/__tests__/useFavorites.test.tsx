// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  uid: '',
  getDb: vi.fn(() => Promise.resolve({})),
  getDocs: vi.fn(),
  openLoginModal: vi.fn(),
  getIdToken: vi.fn(() => Promise.resolve('token')),
}));

vi.mock('next-intl', () => ({ useLocale: () => 'de' }));
vi.mock('@/lib/auth', () => ({
  useLoginModal: () => ({ open: mocks.openLoginModal }),
}));
vi.mock('@/lib/firebase/config', () => ({
  auth: { currentUser: { get uid() { return mocks.uid; }, getIdToken: mocks.getIdToken } },
  getDb: mocks.getDb,
}));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...parts: string[]) => ({ path: parts.join('/') })),
  getDocs: (...args: unknown[]) => mocks.getDocs(...args),
  doc: vi.fn((_db, ...parts: string[]) => ({ path: parts.join('/') })),
  updateDoc: vi.fn(),
}));

import { useFavorites } from '../useFavorites';

function mountFavorites(uid: string) {
  mocks.uid = uid;
  return renderHook(() => useFavorites(uid));
}

function pendingSnapshot() {
  return new Promise<never>(() => {});
}

describe('useFavorites uid isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.getDb.mockResolvedValue({});
    mocks.getDocs.mockImplementation(pendingSnapshot);
  });

  it('shares reads, optimistic changes and rollbacks between simultaneous consumers', async () => {
    mocks.getDocs.mockResolvedValue({ docs: [] });
    let finish!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; })));
    const first = mountFavorites('shared-user');
    const second = renderHook(() => useFavorites('shared-user'));
    await waitFor(() => expect(first.result.current.loading || second.result.current.loading).toBe(false));
    expect(mocks.getDocs).toHaveBeenCalledTimes(1);
    let write!: Promise<boolean>;
    act(() => { write = first.result.current.toggle({ _id: 'spot', name: 'Spot' }); });
    expect(second.result.current.favoriteIds.has('spot')).toBe(true);
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    await act(async () => { finish(new Response(null, { status: 500 })); await write; });
    expect(first.result.current.favoriteIds.size).toBe(0);
    expect(second.result.current.favoriteIds.size).toBe(0);
    vi.unstubAllGlobals();
  });

  it.each(['Neu', ''])('keeps a confirmed note "%s" when an older read arrives', async (note) => {
    const key = 'eatthis_favorites_notes';
    const spot = { restaurantId: 'a', name: 'Cached', note: 'Alt' };
    localStorage.setItem(key, JSON.stringify([spot]));
    let finish!: (value: unknown) => void;
    mocks.getDocs.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useFavorites('notes'));
    await waitFor(() => expect(mocks.getDocs).toHaveBeenCalledOnce());
    await act(async () => result.current.updateNote('a', note));
    await act(async () => {
      finish({ docs: [{ id: 'a', data: () => ({ ...spot, name: 'Fresh' }) }] });
    });
    const expected = [{ ...spot, name: 'Fresh', note }];
    expect(result.current.favorites).toEqual(expected);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(expected);
  });

  it('atomically clears the previous account on uid change and sign-out', async () => {
    window.localStorage.setItem(
      'eatthis_favorites_user-a',
      JSON.stringify([{ restaurantId: 'restaurant-a', name: 'Account A spot' }])
    );

    const { result, rerender } = renderHook(
      ({ uid }: { uid: string | null }) => useFavorites(uid),
      { initialProps: { uid: 'user-a' as string | null } }
    );

    await waitFor(() => expect(result.current.favoriteIds.has('restaurant-a')).toBe(true));
    expect(result.current.favorites).toHaveLength(1);

    rerender({ uid: 'user-b' });
    expect(result.current.favoriteIds.size).toBe(0);
    expect(result.current.favorites).toEqual([]);
    expect(result.current.loading).toBe(true);

    rerender({ uid: null });
    expect(result.current.favoriteIds.size).toBe(0);
    expect(result.current.favorites).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it('discards malformed cached favorites instead of crashing the profile', async () => {
    window.localStorage.setItem(
      'eatthis_favorites_user-a',
      JSON.stringify([{ restaurantId: 'restaurant-a' }, null])
    );

    const { result } = mountFavorites('user-a');

    await waitFor(() => expect(result.current.loading).toBe(true));
    expect(result.current.favoriteIds.size).toBe(0);
    expect(result.current.favorites).toEqual([]);
    expect(window.localStorage.getItem('eatthis_favorites_user-a')).toBeNull();
  });

  it('skips malformed Firestore favorites and refreshes a safe cache', async () => {
    mocks.getDocs.mockResolvedValue({
      docs: [
        { id: 'valid', data: () => ({ name: 'Valid spot', district: 'Mitte' }) },
        { id: 'missing-name', data: () => ({ district: 'Kreuzberg' }) },
        { id: 'bad-photo', data: () => ({ name: 'Bad photo', photo: 42 }) },
      ],
    });

    const { result } = mountFavorites('user-a');

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.favorites).toEqual([
      {
        restaurantId: 'valid',
        name: 'Valid spot',
        district: 'Mitte',
        note: '',
      },
    ]);
    expect(JSON.parse(window.localStorage.getItem('eatthis_favorites_user-a') ?? '[]')).toEqual(
      result.current.favorites
    );
  });

  it('keeps the heart in the login dialog until sign-in starts', async () => {
    window.sessionStorage.clear();
    const { result } = renderHook(() => useFavorites(null));

    await act(async () => {
      await result.current.toggle({ _id: 'restaurant-a', name: 'Spot A' });
    });

    expect(mocks.openLoginModal).toHaveBeenCalledWith({
      kind: 'heart',
      restaurantId: 'restaurant-a',
      name: 'Spot A',
    });
    expect(window.sessionStorage.getItem('eatthis_pending_heart')).toBeNull();
  });

  it('ignores a previous uid read that resolves after an account switch', async () => {
    let resolveFirst:
      | ((value: { docs: Array<{ id: string; data: () => object }> }) => void)
      | null = null;
    mocks.getDocs
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({ docs: [] });

    const { result, rerender } = renderHook(
      ({ uid }: { uid: string | null }) => useFavorites(uid),
      { initialProps: { uid: 'user-a' as string | null } }
    );

    await waitFor(() => expect(mocks.getDocs).toHaveBeenCalledTimes(1));
    rerender({ uid: 'user-b' });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      resolveFirst?.({
        docs: [{ id: 'restaurant-a', data: () => ({ name: 'Account A spot' }) }],
      });
      await Promise.resolve();
    });

    expect(result.current.favoriteIds.size).toBe(0);
    expect(result.current.favorites).toEqual([]);
  });
});

/* Das Herz füllt sich beim Tippen, nicht erst nach /api/heart; gemeldet wird
   nur der allererste Spot, einmal je Gerät. */
describe('useFavorites — Speichern', () => {
  const showNotice = vi.fn();
  const fetchMock = vi.fn(() => Promise.resolve({ ok: true }));

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.showNotice = showNotice;
    fetchMock.mockImplementation(() => Promise.resolve({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    mocks.getDb.mockResolvedValue({});
  });


  it.each(['Neu', ''])('restores the latest confirmed note "%s" when removal fails', async (note) => {
    const uid = 'rollback-note';
    const spot = { restaurantId: 'a', name: 'Spot', note: 'Alt' };
    mocks.getDocs.mockResolvedValue({ docs: [{ id: 'a', data: () => spot }] });
    const { result } = mountFavorites(uid);
    await waitFor(() => expect(result.current.loading).toBe(false));
    const { updateDoc } = await import('firebase/firestore');
    let save!: () => void;
    vi.mocked(updateDoc).mockImplementationOnce(() => new Promise<void>((done) => { save = done; }));
    const writing = result.current.updateNote('a', note);
    await waitFor(() => expect(save).toBeTypeOf('function'));
    let fail!: (value: { ok: boolean }) => void;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { fail = resolve; }));
    let removal!: Promise<boolean>;
    act(() => { removal = result.current.toggle({ _id: 'a', name: 'Spot' }); });
    await waitFor(() => expect(fail).toBeTypeOf('function'));
    await act(async () => { save(); await writing; });
    await act(async () => { fail({ ok: false }); await removal; });
    expect(result.current.favorites).toEqual([{ ...spot, note }]);
    expect(JSON.parse(localStorage.getItem('eatthis_favorites_' + uid)!)).toEqual(result.current.favorites);
  });

  it.each(['add', 'remove'] as const)('keeps a %s made while the initial read is pending', async (action) => {
    const uid = `read-race-${action}`;
    const saved = { restaurantId: 'r-race', name: 'Race Spot' };
    if (action === 'remove') {
      window.localStorage.setItem(`eatthis_favorites_${uid}`, JSON.stringify([saved]));
    }
    let resolveRead!: (snapshot: { docs: { id: string; data: () => typeof saved }[] }) => void;
    mocks.getDocs.mockImplementation(() => new Promise((resolve) => { resolveRead = resolve; }));
    const { result } = mountFavorites(uid);
    await waitFor(() => expect(mocks.getDocs).toHaveBeenCalledOnce());
    await act(async () => {
      await expect(result.current.toggle({ _id: 'r-race', name: 'Race Spot' })).resolves.toBe(true);
    });
    await act(async () => {
      resolveRead({ docs: action === 'remove' ? [{ id: 'r-race', data: () => saved }] : [] });
    });
    expect(result.current.favoriteIds.has('r-race')).toBe(action === 'add');
    expect(JSON.parse(window.localStorage.getItem(`eatthis_favorites_${uid}`) ?? '[]'))
      .toHaveLength(action === 'add' ? 1 : 0);
  });


  it.each(['before', 'after'] as const)('uses the authoritative read arriving %s a failed heart write', async (order) => {
    const uid = `read-failure-${order}`;
    const saved = { restaurantId: 'r-race', name: 'Saved Spot', note: 'Keep me' };
    let resolveRead!: (snapshot: { docs: { id: string; data: () => typeof saved }[] }) => void;
    let resolveWrite!: (response: { ok: boolean }) => void;
    mocks.getDocs.mockImplementation(() => new Promise((resolve) => { resolveRead = resolve; }));
    fetchMock.mockImplementation(() => new Promise((resolve) => { resolveWrite = resolve; }));
    const { result } = mountFavorites(uid);
    await waitFor(() => expect(mocks.getDocs).toHaveBeenCalledOnce());
    let done!: Promise<boolean>;
    act(() => { done = result.current.toggle({ _id: 'r-race', name: 'Race Spot' }); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    if (order === 'before') {
      await act(async () => { resolveRead({ docs: [{ id: 'r-race', data: () => saved }] }); });
    }
    await act(async () => {
      resolveWrite({ ok: false });
      await expect(done).resolves.toBe(false);
    });
    if (order === 'after') {
      await act(async () => { resolveRead({ docs: [{ id: 'r-race', data: () => saved }] }); });
    }
    expect(result.current.favoriteIds.has('r-race')).toBe(true);
    expect(result.current.favorites).toEqual([expect.objectContaining(saved)]);
    expect(JSON.parse(window.localStorage.getItem(`eatthis_favorites_${uid}`) ?? '[]'))
      .toEqual([expect.objectContaining(saved)]);
  });

  it.each(['add', 'remove'] as const)('preserves a successful %s when the next toggle fails before the initial read', async (action) => {
    const uid = `sequential-race-${action}`;
    const saved = { restaurantId: 'r-race', name: 'Race Spot' };
    if (action === 'remove') {
      window.localStorage.setItem(`eatthis_favorites_${uid}`, JSON.stringify([saved]));
    }
    let resolveRead!: (snapshot: { docs: { id: string; data: () => typeof saved }[] }) => void;
    mocks.getDocs.mockImplementation(() => new Promise((resolve) => { resolveRead = resolve; }));
    const { result } = mountFavorites(uid);
    await waitFor(() => expect(mocks.getDocs).toHaveBeenCalledOnce());
    await act(async () => {
      await expect(result.current.toggle({ _id: 'r-race', name: 'Race Spot' })).resolves.toBe(true);
    });
    fetchMock.mockResolvedValueOnce({ ok: false });
    await act(async () => {
      await expect(result.current.toggle({ _id: 'r-race', name: 'Race Spot' })).resolves.toBe(false);
    });
    await act(async () => {
      resolveRead({ docs: action === 'remove' ? [{ id: 'r-race', data: () => saved }] : [] });
    });
    expect(result.current.favoriteIds.has('r-race')).toBe(action === 'add');
    expect(JSON.parse(window.localStorage.getItem(`eatthis_favorites_${uid}`) ?? '[]'))
      .toHaveLength(action === 'add' ? 1 : 0);
  });

  it('sagt beim allerersten Spot einmal, wo die Spots liegen', async () => {
    mocks.getDocs.mockResolvedValue({ docs: [] });
    const { result } = mountFavorites('user-first');
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.toggle({ _id: 'r-1', name: 'Spot 1' });
    });
    expect(showNotice).toHaveBeenCalledOnce();
    expect(showNotice.mock.calls[0][0].detail).toBe('Deine Spots findest du im Profil.');

    /* Entfernt und neu gespeichert ist die Liste wieder leer — der Hinweis
       kommt trotzdem nicht noch einmal. */
    await act(async () => {
      await result.current.toggle({ _id: 'r-1', name: 'Spot 1' });
    });
    await act(async () => {
      await result.current.toggle({ _id: 'r-1', name: 'Spot 1' });
    });
    expect(showNotice).toHaveBeenCalledOnce();
  });

  it('meldet ab dem zweiten Spot nichts', async () => {
    mocks.getDocs.mockResolvedValue({
      docs: [{ id: 'r-0', data: () => ({ name: 'Spot 0' }) }],
    });
    const { result } = mountFavorites('user-more');
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.toggle({ _id: 'r-1', name: 'Spot 1' });
    });

    expect(showNotice).not.toHaveBeenCalled();
  });

  it('fuellt das Herz sofort und nimmt es zurueck, wenn der Server ablehnt', async () => {
    mocks.getDocs.mockResolvedValue({ docs: [] });
    let answer: (value: { ok: boolean }) => void = () => {};
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        })
    );
    const { result } = mountFavorites('user-optimistic');
    await waitFor(() => expect(result.current.loading).toBe(false));

    let done: Promise<boolean> = Promise.resolve(false);
    act(() => {
      done = result.current.toggle({ _id: 'r-1', name: 'Spot 1' });
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(result.current.favoriteIds.has('r-1')).toBe(true);

    /* Ein zweiter Tipp, solange der erste laeuft, schaltet nicht zurueck. */
    await act(async () => {
      await expect(result.current.toggle({ _id: 'r-1', name: 'Spot 1' })).resolves.toBe(false);
    });
    expect(fetchMock).toHaveBeenCalledOnce();

    await act(async () => {
      answer({ ok: false });
      await expect(done).resolves.toBe(false);
    });
    expect(result.current.favoriteIds.has('r-1')).toBe(false);
    expect(showNotice).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
  });

  it('behaelt die Notiz, wenn das Entfernen scheitert', async () => {
    mocks.getDocs.mockResolvedValue({
      docs: [{ id: 'r-1', data: () => ({ name: 'Spot 1', note: 'Mittags hin' }) }],
    });
    fetchMock.mockImplementation(() => Promise.resolve({ ok: false }));
    const { result } = mountFavorites('user-keep-note');
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.toggle({ _id: 'r-1', name: 'Spot 1' });
    });

    expect(result.current.favorites).toEqual([
      { restaurantId: 'r-1', name: 'Spot 1', note: 'Mittags hin' },
    ]);
  });

  /* Das Herz von vor dem Login: die Anmeldung endet im Profil, der Spot steht
     dort in der Liste. Keine Meldung — und auch spaeter kein Hinweis mehr. */
  it('meldet das Herz von vor dem Login nicht und zaehlt es als gezeigt', async () => {
    window.sessionStorage.setItem(
      'eatthis_pending_heart',
      JSON.stringify({ id: 'r-9', at: Date.now() })
    );
    mocks.getDocs.mockResolvedValue({
      docs: [{ id: 'r-9', data: () => ({ name: 'Spot 9' }) }],
    });

    const { result } = mountFavorites('user-pending-first');

    await waitFor(() => expect(result.current.favoriteIds.has('r-9')).toBe(true));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(showNotice).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('eatthis_saved_spots_hint')).toBe('1');
  });
});

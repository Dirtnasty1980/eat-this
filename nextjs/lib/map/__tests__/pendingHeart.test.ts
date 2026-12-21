// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  uid: '',
  getIdToken: vi.fn(() => Promise.resolve('token')),
  fetch: vi.fn(),
}));

vi.mock('@/lib/firebase/config', () => ({
  auth: { currentUser: { get uid() { return mocks.uid; }, getIdToken: mocks.getIdToken } },
  getDb: vi.fn(),
}));

import { rememberPendingHeart } from '../pendingHeart';

const showNotice = vi.fn();

function reload(url = 'https://eatthis.test/map') {
  window.history.replaceState({}, '', new URL(url).pathname + new URL(url).search);
}

beforeEach(() => {
  vi.resetModules();
  mocks.uid = 'user-1';
  mocks.fetch.mockReset().mockResolvedValue({ ok: true });
  showNotice.mockClear();
  window.showNotice = showNotice;
  vi.stubGlobal('fetch', mocks.fetch);
  sessionStorage.clear();
  reload();
});

async function freshSettle(uid: string) {
  const { settlePendingHeart: settle } = await import('../pendingHeart');
  return settle(uid, 'de');
}

describe('pendingHeart', () => {
  it('loest das gemerkte Herz ein, sobald ein Konto da ist', async () => {
    rememberPendingHeart('rest-1');
    await expect(freshSettle('user-1')).resolves.toBe(true);

    expect(mocks.fetch).toHaveBeenCalledWith(
      '/api/heart',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ restaurantId: 'rest-1', action: 'add' }),
      })
    );
    expect(sessionStorage.getItem('eatthis_pending_heart')).toBeNull();
  });

  it('nimmt das Herz auch aus der Adresse — der Weg durch den Posteingang', async () => {
    reload('https://eatthis.test/map?r=vox&heart=rest-2');
    await freshSettle('user-1');

    expect(mocks.fetch).toHaveBeenCalledWith(
      '/api/heart',
      expect.objectContaining({
        body: JSON.stringify({ restaurantId: 'rest-2', action: 'add' }),
      })
    );
    // Der Marker verlaesst die Adresszeile, der offene Spot bleibt stehen.
    expect(window.location.search).toBe('?r=vox');
  });

  it('ruehrt ein abgelaufenes Herz nicht mehr an', async () => {
    sessionStorage.setItem(
      'eatthis_pending_heart',
      JSON.stringify({ id: 'rest-3', at: Date.now() - 11 * 60 * 1000 })
    );
    await freshSettle('user-1');

    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(showNotice).not.toHaveBeenCalled();
  });

  it('does not send a pending heart to another account during the SDK import', async () => {
    rememberPendingHeart('old-spot');
    mocks.uid = 'user-2';
    await expect(freshSettle('user-1')).resolves.toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('loest einmal ein, egal wie viele Listen gleichzeitig lesen', async () => {
    rememberPendingHeart('rest-4');
    const { settlePendingHeart: settle } = await import('../pendingHeart');
    await Promise.all([settle('user-1', 'de'), settle('user-1', 'de')]);

    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it('allows another heart on the same account after the first request settles', async () => {
    rememberPendingHeart('a');
    await freshSettle('user-1');
    rememberPendingHeart('b');
    await freshSettle('user-1');
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(mocks.fetch.mock.calls[1][1].body).restaurantId).toBe('b');
    expect(sessionStorage.getItem('eatthis_pending_heart')).toBeNull();
  });

  it('consumes both markers and keeps the profile tab when the URL wins', async () => {
    rememberPendingHeart('old');
    window.history.replaceState({}, '', '/profile?heart=new#spots');
    await freshSettle('user-1');
    expect(window.location.hash).toBe('#spots');
    expect(JSON.parse(mocks.fetch.mock.calls[0][1].body).restaurantId).toBe('new');
    expect(sessionStorage.getItem('eatthis_pending_heart')).toBeNull();
  });

  it('sagt Bescheid, wenn das Einloesen scheitert', async () => {
    mocks.fetch.mockResolvedValue({ ok: false, status: 500 });
    rememberPendingHeart('rest-5');
    await freshSettle('user-1');

    expect(showNotice).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'error', title: 'Hat nicht geklappt' })
    );
  });

  it('tut nichts, wenn niemand etwas herzen wollte', async () => {
    await expect(freshSettle('user-1')).resolves.toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

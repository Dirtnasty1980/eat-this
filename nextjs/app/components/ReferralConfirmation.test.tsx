// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { bindPendingStarterCard, rememberPendingStarterCard } from '@/lib/auth/pendingStarterCard';
import ReferralConfirmation from './ReferralConfirmation';

type Account = { uid: string; getIdToken: () => Promise<string> };
const mocks = vi.hoisted(() => ({
  subscribe: vi.fn<(_auth: unknown, handler: (user: Account) => void) => () => void>(() => () => {}),
  settle: vi.fn(),
  announce: vi.fn(),
}));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: mocks.subscribe }));
vi.mock('@/lib/firebase/config', () => ({ auth: {}, getDb: vi.fn() }));
vi.mock('@/lib/i18n', () => ({ useTranslation: () => ({ lang: 'de' }) }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/lib/notice', () => ({ notify: vi.fn() }));
vi.mock('@/lib/referral/confirm', () => ({ confirmReferral: async () => true }));
vi.mock('@/lib/auth/signInArrival', () => ({
  settleArrival: mocks.settle,
  announceStarterPackGranted: mocks.announce,
}));

function mount() {
  const firstSubscription = mocks.subscribe.mock.calls.length;
  const view = render(<ReferralConfirmation />);
  const signIn = mocks.subscribe.mock.calls[firstSubscription][1];
  return {
    signIn: (uid: string, getIdToken = async () => 'token') => signIn({ uid, getIdToken }),
    unmount: view.unmount,
  };
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('behält den Wunsch nach einem fehlgeschlagenen Abruf bis zur bestätigten Vergabe', async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ granted: true, faceUpIds: ['m27', 'm10'] }));
  vi.stubGlobal('fetch', request);
  rememberPendingStarterCard('m27');
  const first = mount();
  first.signIn('a');
  await waitFor(() => expect(mocks.settle).toHaveBeenCalledWith('a', false));
  first.unmount();
  const retry = mount();
  retry.signIn('a');
  await waitFor(() => expect(mocks.announce).toHaveBeenCalledWith(['m27', 'm10'], {}, expect.any(Function)));
  expect(request.mock.calls.map(([, options]) => JSON.parse(options.body))).toEqual([
    { mustEatId: 'm27' }, { mustEatId: 'm27' },
  ]);
  retry.signIn('a');
  await Promise.resolve();
  expect(request).toHaveBeenCalledTimes(2);
  expect(bindPendingStarterCard('a')).toBeNull();
});

it('quittiert eine verlorene Antwort erst bei already_claimed und zeigt keine zweite Tour', async () => {
  const request = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ granted: false, reason: 'already_claimed' }));
  vi.stubGlobal('fetch', request);
  rememberPendingStarterCard('m27');
  const view = mount();
  view.signIn('a');
  await waitFor(() => expect(mocks.settle).toHaveBeenCalledTimes(1));
  expect(bindPendingStarterCard('a')).toBe('m27');
  view.signIn('a');
  await waitFor(() => expect(mocks.settle).toHaveBeenCalledTimes(2));
  expect(bindPendingStarterCard('a')).toBeNull();
  expect(mocks.announce).not.toHaveBeenCalled();
});

it('ignoriert eine verspätete Vergabe nach einem Kontowechsel während des Lesens', async () => {
  let resolve!: (value: unknown) => void;
  const json = vi.fn(() => new Promise((done) => { resolve = done; }));
  const request = vi.fn()
    .mockResolvedValueOnce({ ok: true, json })
    .mockResolvedValueOnce(Response.json({ granted: false, reason: 'already_claimed' }));
  vi.stubGlobal('fetch', request);
  rememberPendingStarterCard('m27');
  const view = mount();
  view.signIn('a');
  await waitFor(() => expect(json).toHaveBeenCalledOnce());
  view.signIn('b');
  await waitFor(() => expect(mocks.settle).toHaveBeenCalledWith('b', false));
  resolve({ granted: true, faceUpIds: ['m27'] });
  await Promise.resolve();
  expect(mocks.announce).not.toHaveBeenCalled();
  expect(mocks.settle).toHaveBeenCalledTimes(1);
  expect(bindPendingStarterCard('a')).toBe('m27');
});

it('bindet vor dem Tokenabruf und verwechselt beim Kontowechsel keine Karten', async () => {
  const request = vi.fn().mockImplementation(async () =>
    Response.json({ granted: false, reason: 'already_claimed' })
  );
  vi.stubGlobal('fetch', request);
  rememberPendingStarterCard('m27');
  const view = mount();
  view.signIn('a', async () => { throw new Error('offline'); });
  await waitFor(() => expect(mocks.settle).toHaveBeenCalledWith('a', false));
  view.signIn('b');
  await waitFor(() => expect(mocks.settle).toHaveBeenCalledWith('b', false));
  view.signIn('a');
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(request.mock.calls.map(([, options]) => JSON.parse(options.body))).toEqual([
    {}, { mustEatId: 'm27' },
  ]);
  expect(mocks.announce).not.toHaveBeenCalled();
});

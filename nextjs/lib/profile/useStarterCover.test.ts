// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { starterFace } from '@/lib/must-eat/cardImage';
import { chooseStarterCover, useStarterCover } from './useStarterCover';

const onSnapshot = vi.hoisted(() => vi.fn());
vi.mock('@/lib/firebase/config', () => ({ getDb: async () => ({}) }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  onSnapshot,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  onSnapshot.mockReset();
});

it('takes the selected three cards into an already mounted album and restores them on a new visit', async () => {
  const send = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', send);
  const ids = ['a', 'b', 'c', 'd'];
  const user = { uid: 'one', getIdToken: async () => 'token' };
  const pack = (coverFrontId?: string) => ({
    data: () => ({ type: 'starter', mustEatIds: ids, coverFrontId }),
  });
  onSnapshot.mockImplementation((_ref, listener) => {
    listener(pack());
    return () => {};
  });
  const first = renderHook((id: string) => useStarterCover(id), { initialProps: user.uid });
  await waitFor(() => expect(first.result.current).toEqual(['d', 'b', 'a'].map(starterFace)));
  expect(onSnapshot.mock.calls[0][0]).toBe('users/one/entitlements/starter');
  act(() => chooseStarterCover(user, ids, 2));
  expect(first.result.current).toEqual(['b', 'd', 'c'].map(starterFace));
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith(
      '/api/starter-pack',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ coverFrontId: 'c' }) })
    )
  );
  act(() => onSnapshot.mock.calls[0][1](pack('c')));
  first.unmount();
  onSnapshot.mockImplementation((path, listener) => {
    listener(path.includes('one/') ? pack('c') : { data: () => undefined });
    return () => {};
  });
  const revisit = renderHook((id: string) => useStarterCover(id), { initialProps: user.uid });
  await waitFor(() => expect(revisit.result.current).toEqual(['b', 'd', 'c'].map(starterFace)));
  revisit.rerender('other');
  await waitFor(() => expect(revisit.result.current).toEqual([null, null, null]));
});

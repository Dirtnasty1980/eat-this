// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, ...path) => ({ path: path.join('/') })),
  onSnapshot: vi.fn(),
  setDoc: vi.fn(),
}));
vi.mock('../config', () => ({ getDb: () => Promise.resolve({}) }));

import { onSnapshot, setDoc } from 'firebase/firestore';
import { useUserProfile } from '../useUserProfile';

describe('useUserProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('returns avatar from snapshot', async () => {
    vi.mocked(onSnapshot).mockImplementation((_ref, onNext) => {
      (onNext as (s: { data: () => unknown }) => void)({
        data: () => ({ avatar: 2, profileColor: 'pink' }),
      });
      return () => {};
    });

    const { result } = renderHook(() => useUserProfile('u1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.profile.avatar).toBe(2);
    expect(result.current.profile.color).toBe('pink');
    expect(localStorage.getItem('eatthis_profile_color_u1')).toBe('pink');
  });

  it('returns avatar as null when missing', async () => {
    vi.mocked(onSnapshot).mockImplementation((_ref, onNext) => {
      (onNext as (s: { data: () => unknown }) => void)({
        data: () => ({}),
      });
      return () => {};
    });

    const { result } = renderHook(() => useUserProfile('u1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.profile.avatar).toBeNull();
    expect(result.current.profile.color).toBe('lilac');
  });

  it('saves only the selected color and preserves it when changing the avatar', async () => {
    vi.mocked(onSnapshot).mockImplementation((_ref, onNext) => {
      (onNext as (s: { data: () => unknown }) => void)({
        data: () => ({ avatar: 1, profileColor: 'orange' }),
      });
      return () => {};
    });
    const { result } = renderHook(() => useUserProfile('u1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.setAvatar(2));
    expect(result.current.profile.color).toBe('orange');
    vi.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));
    await expect(result.current.setColor('yellow')).rejects.toThrow('offline');
    expect(localStorage.getItem('eatthis_profile_color_u1')).toBe('orange');
    await result.current.setColor('blue');
    expect(setDoc).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: 'users/u1' }),
      { profileColor: 'blue' },
      { merge: true }
    );
    expect(localStorage.getItem('eatthis_profile_color_u1')).toBe('blue');
  });

  it('setAvatar writes via merge', async () => {
    // Fire onNext so the subscribe effect settles (loading → false). This also
    // lets the hook's lazy `import('firebase/firestore')` resolve before we call
    // setAvatar, which reuses the same code-split chunk.
    vi.mocked(onSnapshot).mockImplementation((_ref, onNext) => {
      (onNext as (s: { data: () => unknown }) => void)({ data: () => ({}) });
      return () => {};
    });
    vi.mocked(setDoc).mockResolvedValue(undefined);

    const { result } = renderHook(() => useUserProfile('u1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.setAvatar(3);
    });

    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'users/u1' }),
      { avatar: 3 },
      { merge: true }
    );
  });

  it('keeps the current avatar and cache when saving fails', async () => {
    vi.mocked(onSnapshot).mockImplementation((_ref, onNext) => {
      (onNext as (s: { data: () => unknown }) => void)({ data: () => ({ avatar: 2 }) });
      return () => {};
    });
    vi.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useUserProfile('u1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await expect(result.current.setAvatar(3)).rejects.toThrow('offline');
    });
    expect(result.current.profile.avatar).toBe(2);
    expect(localStorage.getItem('eatthis_avatar_u1')).toBe('2');
  });

  it('setAvatar is no-op without uid', async () => {
    const { result } = renderHook(() => useUserProfile(null));
    await act(async () => {
      await result.current.setAvatar(2);
    });
    expect(setDoc).not.toHaveBeenCalled();
  });
});

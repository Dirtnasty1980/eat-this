// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({
  user: null as null | { metadata: { creationTime?: string; lastSignInTime?: string } },
  signInWithGoogle: vi.fn<() => Promise<void>>(),
  prepareGoogleSignIn: vi.fn(),
}));
const trackEvent = vi.hoisted(() => vi.fn());

vi.mock('./AuthContext', () => ({
  useAuth: () => ({
    user: authState.user,
    loading: false,
    signInWithGoogle: authState.signInWithGoogle,
    prepareGoogleSignIn: authState.prepareGoogleSignIn,
  }),
}));
vi.mock('@/lib/analytics', () => ({ trackEvent }));

import { useGoogleSignIn } from './useGoogleSignIn';
import { bindPendingStarterCard } from './pendingStarterCard';

function firebaseError(code: string) {
  return Object.assign(new Error(code), { code });
}

describe('useGoogleSignIn', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    authState.user = null;
    authState.signInWithGoogle.mockReset();
    authState.prepareGoogleSignIn.mockReset();
    trackEvent.mockReset();
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('keeps the requested heart for successful sign-in and clears it on failure', async () => {
    const { result } = renderHook(() => useGoogleSignIn(undefined, 'spot'));
    authState.signInWithGoogle.mockRejectedValueOnce(firebaseError('auth/popup-closed-by-user'));
    await act(async () => { await result.current.start(); });
    expect(sessionStorage.getItem('eatthis_pending_heart')).toBeNull();
    authState.signInWithGoogle.mockResolvedValueOnce(undefined);
    await act(async () => { await result.current.start(); });
    expect(JSON.parse(sessionStorage.getItem('eatthis_pending_heart')!).id).toBe('spot');
  });

  it('disables Google only while the popup request is pending', async () => {
    let finish!: () => void;
    authState.signInWithGoogle.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const { result } = renderHook(() => useGoogleSignIn('me-42'));
    let request!: Promise<void>;
    act(() => {
      request = result.current.start();
    });
    expect(result.current.phase).toBe('busy');
    expect(bindPendingStarterCard('a')).toBe('me-42');
    await act(async () => {
      finish();
      await request;
    });
    expect(result.current.phase).toBe('idle');
    expect(trackEvent).toHaveBeenCalledWith('login_start', { method: 'google' });
  });

  it('immediately restores the form with a quiet note when Google is cancelled', async () => {
    authState.signInWithGoogle.mockRejectedValue(firebaseError('auth/popup-closed-by-user'));
    const { result } = renderHook(() => useGoogleSignIn('me-9'));
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.phase).toBe('idle');
    expect(result.current.note).toBe('cancelled');
    expect(bindPendingStarterCard('b')).toBeNull();
    expect(result.current.noteKey).toBe('auth.googleCancelled');
  });

  it('names a blocked window and a failed handover differently', async () => {
    authState.signInWithGoogle.mockRejectedValueOnce(firebaseError('auth/popup-blocked'));
    const { result } = renderHook(() => useGoogleSignIn());

    await act(async () => {
      await result.current.start();
    });
    expect(result.current.note).toBe('blocked');
    expect(result.current.noteKey).toBe('auth.errGooglePopupBlocked');

    authState.signInWithGoogle.mockRejectedValueOnce(firebaseError('auth/internal-error'));
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.note).toBe('failed');
    expect(result.current.noteKey).toBe('auth.errGooglePopup');

    // Ein neuer Versuch raeumt die alte Zeile weg, bevor das Fenster aufgeht.
    authState.signInWithGoogle.mockResolvedValueOnce(undefined);
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.noteKey).toBeNull();
  });
  it('hands the popup warm-up through untouched', () => {
    const { result } = renderHook(() => useGoogleSignIn());
    result.current.prepare();
    expect(authState.prepareGoogleSignIn).toHaveBeenCalledTimes(1);
  });
});

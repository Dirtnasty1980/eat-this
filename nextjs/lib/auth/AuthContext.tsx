'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { SIGNED_IN_EVENT } from './afterSignIn';
import * as Sentry from '@/lib/sentry/client-reporting';
import { clearMapDataCaches, reconcileMapDataCacheIdentity } from '@/lib/map/map-data-cache';

// ─── Types ─────────────────────────────────────────────────────────────────

interface AuthContextValue {
  user: User | null;
  /** True while the initial auth state is being resolved from Firebase. */
  loading: boolean;
  /**
   * Das Konto, das Firebase meldet, schon bevor die Bild-Sitzung steht und
   * `user` freigegeben wird: `undefined`, bis Firebase sich gemeldet hat,
   * `null` ohne Konto. Nur für Abrufe, die per ID-Token laufen und darum
   * nicht auf die Sitzung warten müssen (useMapData).
   */
  firebaseUid: string | null | undefined;
  /**
   * Ob der Server das Konto als Admin kennt (ADMIN_EMAILS bzw. Claim). Nur für
   * die Sichtbarkeit von Admin-Eingängen — geschützt wird serverseitig.
   */
  isAdmin: boolean;
  /**
   * Lädt den Popup-Helfer vor. Aufrufen, sobald eine Anmelde-Oberfläche
   * sichtbar wird — ohne das frisst der Popup-Blocker den ersten Klick
   * (siehe googlePopupWarmup.ts).
   */
  prepareGoogleSignIn: () => void;
  /**
   * Meldet mit Google an. Wird das Popup vom Browser geblockt, schaltet der
   * Aufruf selbsttätig auf den Redirect-Weg um — dann kehrt der Leser über
   * `returnTo` zurück (Vorgabe: die aktuelle Adresse), und diese Promise löst
   * nie auf, weil die Seite vorher navigiert.
   */
  signInWithGoogle: (options?: { returnTo?: string }) => Promise<void>;
  signOut: () => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
}

// ─── Context ───────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

// All cookie mutations in this document share a queue, including remounts.
// Do not abort requests: their Set-Cookie may already be on its way.
let sessionMutation: Promise<unknown> = Promise.resolve();

/** Die Starter-Pack-Tour im Sprachlayout überlebt den seitengebundenen Provider. */
export function waitForImageSessionSync() {
  return sessionMutation;
}

// Shared with the queue: a remount must not schedule a signed-in sync during logout.
let endingSessions = 0;
function enqueueSessionMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = sessionMutation.then(operation);
  sessionMutation = result.catch(() => undefined);
  return result;
}

const PREMIUM_ACCESS_URL = '/api/auth/premium-access';

async function clearPremiumAccess(): Promise<void> {
  // Keep cleanup running during navigation. If the DELETE route appears
  // missing or unsupported, retry once through the explicit POST action.
  let response = await fetch(PREMIUM_ACCESS_URL, { method: 'DELETE', keepalive: true });
  if (response.status === 404 || response.status === 405) {
    response = await fetch(PREMIUM_ACCESS_URL, {
      method: 'POST',
      redirect: 'error',
      headers: { 'X-EatThis-Action': 'clear-premium-access' },
    });
  }
  if (!response.ok) throw new Error(`Failed to clear premium access (HTTP ${response.status})`);
}

/** Liefert, ob der Server das Konto als Admin kennt. */
async function synchronizePremiumAccess(user: User | null): Promise<boolean> {
  if (!user) {
    await clearPremiumAccess();
    return false;
  }
  const idToken = await user.getIdToken();
  const response = await fetch(PREMIUM_ACCESS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!response.ok) throw new Error('Failed to synchronize premium access');
  const body = (await response.json().catch(() => null)) as { admin?: unknown } | null;
  return body?.admin === true;
}

/* Ein Versuch reicht nicht. Der Aufruf faellt typischerweise genau dann aus,
   wenn er am wichtigsten ist: direkt nach dem Magic-Link-Redirect, waehrend
   das Netz der Mail-App noch auf das neue Dokument umschaltet. Ein einzelner
   Aussetzer darf keine Anmeldung kosten. */
const SYNC_RETRY_DELAY_MS = 600;

async function synchronizePremiumAccessWithRetry(user: User | null): Promise<boolean> {
  try {
    return await synchronizePremiumAccess(user);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, SYNC_RETRY_DELAY_MS));
  }
  return synchronizePremiumAccess(user);
}

// ─── Provider ──────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentity] = useState<{ user: User | null }>({ user: null });
  const [loading, setLoading] = useState(true);
  const [firebaseUid, setFirebaseUid] = useState<string | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState(false);

  // Synchronize the server-verifiable image session before exposing a Firebase
  // identity to the app. onIdTokenChanged also refreshes the session when the
  // SDK rotates its ID token.
  useEffect(() => {
    let active = true;
    let generation = 0;
    let unsubscribe: (() => void) | undefined;
    function identityChanged(firebaseUser: User | null) {
      if (endingSessions > 0 && firebaseUser) return;
      const currentGeneration = ++generation;
      setLoading(true);
      setFirebaseUid(firebaseUser?.uid ?? null);
      reconcileMapDataCacheIdentity(firebaseUser?.uid ?? null);
      let admin = false;
      void enqueueSessionMutation(async () => {
        if (!active || currentGeneration !== generation || (endingSessions > 0 && firebaseUser)) {
          return false;
        }
        return synchronizePremiumAccessWithRetry(firebaseUser).catch(async (error: unknown) => {
          // Cleanup belongs to the same queue entry as the failed sync.
          await clearPremiumAccess().catch(() => undefined);
          throw error;
        });
      })
        .then((result) => {
          admin = result;
        })
        .catch((error: unknown) => {
          /* Die Bild-Sitzung ist ein Nebenaufruf. Fällt sie aus, fehlen
             signierte Bilder; die Anmeldung selbst hält Firebase, und die darf
             ein Fehlschlag hier nicht wegwerfen: Sonst zeigte die App „nicht
             angemeldet", bis eine Stunde später das Token rotiert. Also: melden
             statt schlucken, und den angemeldeten Zustand behalten. */
          Sentry.captureException(error, {
            level: 'error',
            tags: {
              auth_flow: 'premium_access_sync',
              auth_sync_target: firebaseUser ? 'signed_in' : 'signed_out',
            },
          });
          console.warn('[auth] premium access sync failed:', error);
        })
        .finally(() => {
          if (!active || currentGeneration !== generation) return;
          setIdentity({ user: firebaseUser });
          setIsAdmin(admin);
          setLoading(false);
        });
    }
    // No account code is needed to render the public server response.
    // Retry an interrupted download once, without subscribing after unmount.
    async function subscribe() {
      const client = await import('./client');
      if (!active) return;
      unsubscribe = client.onIdTokenChanged(client.auth, identityChanged);
      void client.finishGoogleRedirect();
    }
    // After both attempts fail, reconnect on restored connectivity or a
    // successful login. Disarm both events before starting a single retry.
    function stopRecovery() {
      window.removeEventListener('online', recover);
      window.removeEventListener(SIGNED_IN_EVENT, recover);
    }
    function recover() {
      stopRecovery();
      void subscribe().catch(onFailure);
    }
    function onFailure(error: unknown) {
      if (!active) return;
      Sentry.captureException(error, { tags: { auth_flow: 'initialize' } });
      setFirebaseUid(null);
      setLoading(false);
      window.addEventListener('online', recover);
      window.addEventListener(SIGNED_IN_EVENT, recover);
    }
    void subscribe().catch(async () => {
      if (!active) return;
      await new Promise(resolve => setTimeout(resolve, SYNC_RETRY_DELAY_MS));
      if (active) await subscribe();
    }).catch(onFailure);
    return () => {
      active = false;
      stopRecovery();
      unsubscribe?.();
    };
  }, []);

  // ─── Auth operations ─────────────────────────────────────────────────────

  const prepareGoogleSignIn = useCallback(() => {
    void import('./client').then(({ warmGooglePopup }) => warmGooglePopup()).catch(() => {
      // Der Klick versucht den Download erneut.
    });
  }, []);

  const signInWithGoogle = useCallback(async (options?: { returnTo?: string }): Promise<void> => {
    const client = await import('./client');
    return client.signInWithGoogle(options);
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    // Clear the HttpOnly premium-image capability before Firebase drops the
    // browser identity. Failure is surfaced to the caller so a shared browser
    // never appears signed out while retaining the short-lived capability.
    clearMapDataCaches();
    endingSessions += 1;
    try {
      await enqueueSessionMutation(async () => {
        await clearPremiumAccess();
        const { auth, signOut } = await import('./client');
        await signOut(auth);
      });
    } finally {
      endingSessions -= 1;
    }
  }, []);

  const updateDisplayName = useCallback(async (name: string): Promise<void> => {
    const { auth, updateProfile } = await import('./client');
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Not authenticated');
    await updateProfile(currentUser, { displayName: name });
    // Preserve the SDK instance, including its prototype methods.
    if (auth.currentUser === currentUser) setIdentity({ user: currentUser });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: identity.user,
      loading,
      firebaseUid,
      isAdmin,
      prepareGoogleSignIn,
      signInWithGoogle,
      signOut,
      updateDisplayName,
    }),
    [
      identity,
      loading,
      firebaseUid,
      isAdmin,
      prepareGoogleSignIn,
      signInWithGoogle,
      signOut,
      updateDisplayName,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ─── Hook ──────────────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

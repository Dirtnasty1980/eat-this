'use client';

/**
 * Die Starter-Pack-Einblendung nach einer Anmeldung (SignInReward).
 *
 * Der verlässliche Auslöser ist die Vergabe selbst: `/api/starter-pack`
 * antwortet `granted: true` genau einmal pro Konto, egal über welchen Weg die
 * Anmeldung lief und auf welcher Seite sie herauskommt. Einen Zustandswechsel
 * im selben Dokument (erst kein `uid`, dann einer) gibt es nur beim
 * Google-Popup; Magic-Link und Redirect laden hart neu.
 */

/** Bekommt die offenen Karten des frisch vergebenen Packs mit Gericht und Spot. */
type GrantedListener = (
  faceUpIds: string[],
  labels: Record<string, string>,
  chooseCover?: (front: number) => void
) => void;

/** Die Meldung kam, bevor jemand zuhörte; der erste Abonnent bekommt sie. */
let grantedLatched: Parameters<GrantedListener> | null = null;
const listeners = new Set<GrantedListener>();

/** Nach einer Antwort `granted: true` von `/api/starter-pack`. */
export function announceStarterPackGranted(
  faceUpIds: string[] = [],
  labels: Record<string, string> = {},
  chooseCover?: (front: number) => void
): void {
  if (listeners.size === 0) {
    grantedLatched = [faceUpIds, labels, chooseCover];
    return;
  }
  for (const listener of listeners) listener(faceUpIds, labels, chooseCover);
}

export function subscribeStarterPackGranted(listener: GrantedListener): () => void {
  listeners.add(listener);
  if (grantedLatched) {
    const grant = grantedLatched;
    grantedLatched = null;
    listener(...grant);
  }
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Ob nach einer Anmeldung die Tour kommt, je Konto.
 *
 * Der Weg ins Profil wartet darauf (EmailLinkSignIn): Das Profil darf nicht
 * offen dastehen, bis `/api/starter-pack` antwortet und die Tour aufgeht. So
 * liegt der Ink-Grund der Tour schon, wenn die Seite wechselt.
 *
 * Die Antwort kann vor der Frage kommen (der Auth-Listener feuert, bevor
 * `signInWithEmailLink` zurückkehrt), deshalb gemerkt statt nur gemeldet.
 * Gelesen wird sie nur einmal: Eine zweite Anmeldung im selben Seitenleben
 * wartet auf ihre eigene Antwort statt auf die alte.
 */
const ARRIVAL_WAIT_MS = 8000;
const decided = new Map<string, boolean>();
const waiters = new Set<() => void>();

/** Nach jeder Runde des Starter-Pack-Abgleichs: `granted` heißt, die Tour kommt. */
export function settleArrival(uid: string, granted: boolean): void {
  decided.set(uid, granted);
  for (const wake of [...waiters]) wake();
}

/** Löst auf, sobald feststeht, ob die Tour kommt; hängt der Server, nach
 *  ARRIVAL_WAIT_MS mit `false` — eine verspätete Vergabe öffnet sie trotzdem. */
export function arrivalDecided(uid: string): Promise<boolean> {
  const known = decided.get(uid);
  if (known !== undefined) {
    decided.delete(uid);
    return Promise.resolve(known);
  }
  return new Promise((resolve) => {
    const finish = (granted: boolean) => {
      window.clearTimeout(timer);
      waiters.delete(wake);
      decided.delete(uid);
      resolve(granted);
    };
    const wake = () => {
      const granted = decided.get(uid);
      if (granted !== undefined) finish(granted);
    };
    const timer = window.setTimeout(() => finish(false), ARRIVAL_WAIT_MS);
    waiters.add(wake);
  });
}

'use client';
import { HEART_PARAM } from '@/lib/auth/loginContinueUrl';
import { notify } from '@/lib/notice';

/**
 * Das Herz, das jemand vergeben wollte, bevor der Login dazwischenkam: wer
 * ausgeloggt auf ein Herz tippt, bekommt das Login-Modal, und die Absicht wird
 * eingeloest, sobald ein Konto da ist.
 *
 * Zwei Traeger, weil der Login zwei Wege nimmt:
 *   sessionStorage — Google. Popup bleibt im selben Dokument, der
 *     Redirect-Ausweichweg (siehe AuthContext) kommt in denselben Tab zurueck.
 *   ?heart=<id>    — Magic-Link. Der Link oeffnet oft in einem anderen
 *     Browser (Gmail-App → Chrome), dort ist der sessionStorage leer; nur die
 *     Continue-URL ueberlebt den Posteingang.
 *
 * Der Merker verfaellt: er deckt nur die Sekunden zwischen Tap und Anmeldung im
 * selben Tab ab. Wer das Modal wegklickt und spaeter ueber das Burger-Menue
 * hereinkommt, soll nicht ploetzlich einen Spot geherzt bekommen.
 */

const STORAGE_KEY = 'eatthis_pending_heart';
const PENDING_TTL_MS = 10 * 60 * 1000;

export function rememberPendingHeart(restaurantId: string) {
  const marker = JSON.stringify({ id: restaurantId, at: Date.now() });
  try {
    sessionStorage.setItem(STORAGE_KEY, marker);
    return () => {
      try {
        if (sessionStorage.getItem(STORAGE_KEY) === marker) sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Storage can become unavailable during the popup.
      }
    };
  } catch {
    /* private mode — der URL-Traeger deckt den Mail-Weg trotzdem ab */
  }
}

function takeFromStorage(): string | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { id?: unknown; at?: unknown };
    if (typeof parsed.id !== 'string' || !parsed.id) return null;
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > PENDING_TTL_MS) return null;
    return parsed.id;
  } catch {
    return null;
  }
}

/* Der Marker verlaesst die Adresszeile, sobald er gelesen ist: ein Reload
   duerfte den Spot sonst ein zweites Mal herzen — und ein geteilter Link
   jedem Empfaenger ein Herz unterschieben. */
function takeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const id = params.get(HEART_PARAM);
  if (!id || (params.get('mode') === 'signIn' && params.has('oobCode'))) return null;
  params.delete(HEART_PARAM);
  const query = params.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
  );
  return id;
}

async function applyPendingHeart(uid: string, restaurantId: string, locale: string): Promise<boolean> {
  try {
    const { auth } = await import('@/lib/firebase/config');
    const user = auth.currentUser;
    if (user?.uid !== uid) return false;
    const token = await user.getIdToken();
    /* Immer 'add', nie ein Toggle: der Tap von vorhin galt einem leeren Herz,
       und /api/heart ist bei 'add' idempotent. */
    const res = await fetch('/api/heart', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ restaurantId, action: 'add' }),
    });
    if (!res.ok) throw new Error(`heart ${res.status}`);
  } catch {
    notify('actionFailed', locale);
    return false;
  }
  return true;
}

let settling: { uid: string; promise: Promise<boolean> } | null = null;

/**
 * Loest ein ausstehendes Herz ein und meldet, ob dabei ein Spot gespeichert
 * wurde.
 *
 * useFavorites wartet darauf, BEVOR es die Favoriten liest — sonst laeuft die
 * Leseanfrage gegen den Stand von vor dem Schreiben, und das gerade vergebene
 * Herz waere im ersten Bild wieder leer. Mehrere useFavorites auf einer Seite
 * (Karte und Buddy-Widget) teilen sich dieselbe Zusage: eingeloest wird einmal.
 *
 * Eine Bestaetigung gibt es nicht: die Anmeldung endet im Profil, der Spot
 * steht dort in der Liste. Nur ein Fehlschlag meldet sich hier.
 */
export function settlePendingHeart(uid: string, locale: string): Promise<boolean> {
  if (settling?.uid === uid) return settling.promise;
  const fromUrl = takeFromUrl();
  const fromStorage = takeFromStorage();
  const restaurantId = fromUrl ?? fromStorage;
  if (!restaurantId) return Promise.resolve(false);
  const promise = applyPendingHeart(uid, restaurantId, locale).finally(() => {
    if (settling?.promise === promise) settling = null;
  });
  settling = { uid, promise };
  return promise;
}

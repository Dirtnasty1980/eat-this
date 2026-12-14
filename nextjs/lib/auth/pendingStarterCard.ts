'use client';
import { STARTER_PARAM } from './loginContinueUrl';

/**
 * Die verdeckte Karte, die ein Gast angetippt hat, bevor der Login dazwischenkam.
 *
 * Die Anmelde-Tafel auf der Karte verspricht: „20 Must Eats — diese ist
 * dabei." Damit das stimmt, muss die Karte den Weg zum Konto überleben und
 * beim Einlösen des Starter Packs (POST /api/starter-pack) mitfahren, wo sie
 * garantiert dabei ist.
 *
 * Zwei Träger, aus demselben Grund wie beim Herz (lib/map/pendingHeart.ts):
 *   sessionStorage — Google. Das Popup bleibt im selben Dokument.
 *   ?starter=<id>  — Magic-Link. Der Link öffnet routinemäßig in einem
 *     anderen Browser (Mail-App → Chrome); dort ist der sessionStorage leer,
 *     nur die Continue-URL überlebt den Posteingang.
 *
 * Die Frist von zehn Minuten beginnt beim Anmeldeversuch.
 */

const STORAGE_KEY = 'eatthis_pending_starter_card';
const PENDING_TTL_MS = 10 * 60 * 1000;

type PendingCard = { id: string; at: number };
const accountKey = (uid: string) => `${STORAGE_KEY}:${uid}`;
const fallback = new Map<string, PendingCard>();

export function validStarterCardId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 120;
}

function save(key: string, card: PendingCard | null): void {
  fallback.delete(key);
  try {
    if (card) sessionStorage.setItem(key, JSON.stringify(card));
    else sessionStorage.removeItem(key);
  } catch {
    // Bei gesperrtem Speicher gilt die Auswahl nur im aktuellen Dokument.
    if (card) fallback.set(key, card);
  }
}

export function rememberPendingStarterCard(mustEatId: string) {
  if (!validStarterCardId(mustEatId)) return;
  const at = Date.now();
  save(STORAGE_KEY, { id: mustEatId, at });
  return () => {
    const pending = read(STORAGE_KEY);
    if (pending?.id === mustEatId && pending.at === at) save(STORAGE_KEY, null);
  };
}

function read(key: string): PendingCard | null {
  try {
    const card: Partial<PendingCard> | null =
      fallback.get(key) ?? JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (!card) return null;
    if (
      validStarterCardId(card.id) &&
      typeof card.at === 'number' &&
      card.at <= Date.now() &&
      Date.now() - card.at <= PENDING_TTL_MS
    ) {
      return { id: card.id, at: card.at };
    }
  } catch {
    /* Fehlerhafte und abgelaufene Einträge verwerfen. */
  }
  save(key, null);
  return null;
}

/* Der Marker verlässt die Adresszeile, sobald er gelesen ist — ein geteilter
   Link soll dem Empfänger keine fremde Absicht unterschieben. */
function takeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const id = params.get(STARTER_PARAM);
  if (id === null || (params.get('mode') === 'signIn' && params.has('oobCode'))) return null;
  params.delete(STARTER_PARAM);
  const query = params.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
  );
  return validStarterCardId(id) ? id : null;
}

/** Vor dem ersten await ans Konto binden. Ein erneuter Versuch im selben
 *  Tab behält die ursprüngliche Frist, auch nach einem Reload. */
export function bindPendingStarterCard(uid: string): string | null {
  if (typeof window === 'undefined') return null;
  const fromUrl = takeFromUrl();
  const card = fromUrl ? { id: fromUrl, at: Date.now() } : read(STORAGE_KEY);
  const key = accountKey(uid);
  if (!card) return read(key)?.id ?? null;
  save(key, card);
  save(STORAGE_KEY, null);
  return card.id;
}

export function clearPendingStarterCard(uid: string): void {
  save(accountKey(uid), null);
}

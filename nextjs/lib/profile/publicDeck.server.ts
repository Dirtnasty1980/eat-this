import 'server-only';
import { cache } from 'react';
import { getAdminAuth } from '@/lib/firebase/admin';
import { resolveEntitlements } from '@/lib/firebase/entitlements';
import { getUnlockedMustEatDates } from '@/lib/firebase/unlockedMustEats.server';
import { getCachedMapData } from '@/lib/map/cached-sanity';
import { getCollectedArchivedMustEats } from '@/lib/must-eat/archive.server';
import { composeAccountSurface } from '@/lib/map/visible-restaurants.server';
import { UID_SHAPE } from '@/lib/referral/constants';
import { getPublicMustEatIds } from '@/lib/map/server-initial-map-data';
import { buildAlbum, FALLBACK_DISTRICT } from './mustEatAlbum';

/** Ein Bezirk der oeffentlichen Ansicht — Name und Staende, sonst nichts. */
interface PublicDeckGroup {
  district: string;
  done: number;
  total: number;
}

/** Eine Karte der oeffentlichen Wand — siehe `PublicDeck.cards`. */
export type PublicDeckCard =
  | { kind: 'shown'; image: string }
  | { kind: 'held' }
  | { kind: 'missing' };

/**
 * Was von einem Deck oeffentlich sichtbar ist.
 *
 * Die Aufzaehlung IST die Zugriffsgrenze: was hier nicht steht, verlaesst den
 * Server nicht. Kein Gericht, kein Bild, keine Notiz, keine Spot-Namen, keine
 * E-Mail. Ein Deck sagt oeffentlich, WIE VIEL jemand hat und WO — nicht, was
 * drauf steht und nicht, wo er isst.
 */
interface PublicDeck {
  /** Vorname aus dem Anzeigenamen. Null, wenn das Konto keinen gepflegt hat. */
  name: string | null;
  /** Wie viele Karten umgedreht sind, und wie viele es ueberhaupt gibt: der Satz,
   *  mit dem die Seite fuer das Produkt wirbt („hat 10 von 25 umgedreht, 15
   *  fehlen noch"). */
  revealed: number;
  total: number;
  /**
   * Eine Karte je Platz, in Kartenreihenfolge (001, 002, 003 …, wie im
   * eigenen Deck), in einem von drei Zustaenden:
   *
   * - `shown` — offen, mit Bild. Das bekommen NUR Karten, die ohnehin jedem
   *   anonymen Besucher offen liegen: dieselbe Menge, die
   *   `/api/must-eat-image` ohne Cookie ausliefert (`getPublicMustEatIds`,
   *   der kuratierte Anon-Satz). Wer diese Grenze
   *   verschiebt, verschenkt den bezahlten Teil des Produkts an jeden, der
   *   einen geteilten Link hat.
   * - `held` — gesammelt, aber nicht fuer fremde Augen. Rueckseite, kein Bild.
   * - `missing` — noch nicht gesammelt.
   *
   * Die Unterscheidung verraet nichts, was der Satz darueber nicht schon sagt:
   * die Seite sortiert die Wand nach Zustand, die Position einer Karte (und
   * damit, welche es ist) geht also nicht mit hinaus.
   *
   * Kein Gericht, keine Nummer, kein Spot: auch `held` traegt nur den Zustand.
   */
  cards: PublicDeckCard[];
  groups: PublicDeckGroup[];
}

/* Der Anzeigename kommt aus dem Google-Konto. Nur der erste Teil, und
   ausdruecklich OHNE den Rueckfall auf die E-Mail-Adresse, den das eigene
   Profil benutzt (`(user.email ?? '').split('@')[0]`): dort steht die Adresse
   vor dem eigenen Auge, hier stuende der halbe Login oeffentlich im Netz. */
function firstNameOf(displayName: string | null | undefined): string | null {
  const first = (displayName ?? '').trim().split(/\s+/)[0];
  return first || null;
}

/**
 * Das Deck eines fremden Kontos, so weit es oeffentlich sein darf.
 *
 * Jedes nutzerbezogene Dokument ist in `firestore.rules` ausschliesslich fuer
 * seinen Eigentuemer lesbar; diese Funktion greift mit dem Admin-SDK daran
 * vorbei und ist die einzige Stelle, an der Kontodaten an Unangemeldete gehen.
 * Deshalb baut sie ein eigenes, enges Objekt auf: was `PublicDeck` nicht nennt,
 * kann nicht mitfliegen.
 *
 * Die bezahlten Felder waeren ohnehin nicht zu holen:
 * `hydrateAuthorizedMustEats` wird hier nie aufgerufen, und die Bildstrecke
 * haengt am HttpOnly-Cookie, das ein fremder Browser nicht hat.
 *
 * `null` heisst „gibt es nicht" und fuehrt zu 404, fuer eine kaputte uid wie
 * fuer eine, die es nicht gibt, damit die Seite nicht verraet, welche Konten
 * existieren.
 *
 * In `cache()` gewickelt, weil die Seite sie zweimal pro Anfrage braucht
 * (generateMetadata und Rendern); `cache()` gilt genau eine Anfrage lang.
 */
export const getPublicDeck = cache(async (uid: string): Promise<PublicDeck | null> => {
  if (!UID_SHAPE.test(uid)) return null;

  /* Im Dev-Server serialisiert React jeden awaiteten Wert in den
     Flight-Payload, also auch diesen UserRecord. Das ist eine Dev-Einrichtung;
     der Produktionsbau enthaelt davon nichts (gegen `build:isolated`
     nachmessen, bevor man es fuer einen Fund haelt). */
  let account;
  try {
    account = await getAdminAuth().getUser(uid);
  } catch {
    return null;
  }

  /* Dieselbe Identitaet, die /api/map-data aus dem ID-Token liest — hier aus
     dem Konto selbst, weil der Aufrufer ein Fremder ist. Sie entscheidet ueber
     den Admin-Weg, und der gehoert dem Deck, nicht dem Betrachter. */
  if (!account.emailVerified && account.customClaims?.admin !== true) return null;
  const identity = {
    email: account.email ?? null,
    emailVerified: account.emailVerified,
    admin: account.customClaims?.admin === true,
  };

  const [ent, reveals, { restaurants: all, mustEats: allMustEats }, publicMustEatIds] =
    await Promise.all([
      resolveEntitlements(uid, identity),
      getUnlockedMustEatDates(uid),
      getCachedMapData(),
      getPublicMustEatIds(),
    ]);

  /* Dieselbe Ableitung wie /api/map-data — eine Funktion, nicht zwei Kopien: das
     geteilte Deck und das Profil desselben Kontos zeigen dieselbe Zahl. */
  const [surface, archivedMustEats] = await Promise.all([
    composeAccountSurface({ all, allMustEats, ent, unlockedIds: new Set(reveals.keys()) }),
    getCollectedArchivedMustEats(uid, ent, reveals),
  ]);

  const districtByRest = new Map(
    surface.restaurants.map((r) => [r._id, r.bezirk?.name ?? r.district ?? FALLBACK_DISTRICT])
  );
  const ownedIds = new Set(surface.restaurants.map((r) => r._id));
  const ownedMustEats = allMustEats.filter((m) => ownedIds.has(m.restaurant._id));

  /* Dieselbe Funktion wie im eigenen Deck, nicht eine zweite Rechnung
     daneben: Reihenfolge und Nummerierung muessen zwischen /profile und
     /deck/<uid> uebereinstimmen, sonst traegt dieselbe Karte zwei Zahlen. */
  const album = buildAlbum(
    [...ownedMustEats, ...archivedMustEats],
    new Set([...surface.faceUpIds, ...archivedMustEats.map(({ _id }) => _id)]),
    (m) => districtByRest.get(m.restaurant._id) ?? m.restaurant.district ?? FALLBACK_DISTRICT
  );

  /* Nur der oeffentliche Satz bekommt ein Bild — siehe PublicDeck.cards. */
  const cards = album.slots.map((slot): PublicDeckCard => {
    if (!slot.collected) return { kind: 'missing' };
    if (slot.mustEat?.archived || !publicMustEatIds.has(slot.id)) return { kind: 'held' };
    return { kind: 'shown', image: `/api/must-eat-image/${encodeURIComponent(slot.id)}` };
  });

  const groups = album.groups.map((g) => ({
    district: g.group,
    done: g.slots.filter((s) => s.collected).length,
    total: g.slots.length,
  }));

  return {
    name: firstNameOf(account.displayName),
    revealed: album.slots.filter((s) => s.collected).length,
    total: album.slots.length,
    cards,
    groups,
  };
});

import { readBody } from '@/lib/http/readBody';
import { NextResponse } from 'next/server';
import { FieldValue, type WithFieldValue } from 'firebase-admin/firestore';
import * as Sentry from '@sentry/nextjs';
import { getAdminFirestore } from '@/lib/firebase/admin';
import { verifyBearer } from '@/lib/firebase/bearerAuth';
import { getCachedMapData } from '@/lib/map/cached-sanity';
import { composeAccountSurface } from '@/lib/map/visible-restaurants.server';
import { getUnlockedMustEatIds } from '@/lib/firebase/unlockedMustEats.server';
import { resolveEntitlements, type Entitlement } from '@/lib/firebase/entitlements';
import { setPremiumAccessCookie } from '@/lib/must-eat/premium-access';
import { sampleN } from '@/lib/referral/pools';
import {
  STARTER_PACK_CARDS,
  STARTER_PACK_DOC_ID,
  placeWantedFirst,
  starterPackPool,
} from '@/lib/starter-pack';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Das Starter Pack einlösen — einmal pro Konto, für immer.
 *
 * Aufgerufen nach jeder Anmeldung (ReferralToastListener, derselbe
 * Auth-Listener wie die Einladungsbestätigung). Die Route ist absichtlich
 * nicht an ein frisches Konto gebunden: wer sich seit Jahren anmeldet, hat
 * dasselbe Pack verdient wie jemand, der heute kommt. Was sie bindet, ist die
 * Doc-ID — `create()` auf einen belegten Pfad schlägt fehl, und das ist die
 * Antwort „hast du schon".
 *
 * Verschenkt wird aus dem, was NICHT ohnehin offen liegt: das öffentliche
 * Schaufenster ist kein Geschenk. Zufällig gezogen,
 * damit zwei Konten nicht denselben Stapel bekommen — ein Album, das bei jedem
 * gleich aussieht, ist keine Sammlung.
 *
 * Alle gezogenen Karten sind sofort offen.
 *
 * Eine Ausnahme vom Zufall: `mustEatId` im Body. Das ist die Karte, die der
 * Gast auf der Map angetippt hat, bevor die Anmelde-Tafel kam — sie hat ihm
 * „diese ist dabei" versprochen, also liegt sie garantiert offen im Pack
 * (placeWantedFirst). Unbekannte oder schon offene Karten ignoriert die Route
 * still: das Pack wird dann eben zufällig gezogen.
 */
export async function POST(req: Request) {
  const auth = await verifyBearer(req);
  if (auth.status === 'missing') {
    return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  }
  if (auth.status === 'invalid') {
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
  }
  const { uid, identity } = auth;
  const raw = await readBody(req, 2048);
  if (raw === null) return new Response(null, { status: 413 });
  let body;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const ref = getAdminFirestore()
    .collection('users')
    .doc(uid)
    .collection('entitlements')
    .doc(STARTER_PACK_DOC_ID);

  /* Billiger Vorab-Blick: die allermeisten Aufrufe sind Wiederkehrer, und für
     die soll die Route nicht erst Sanity und Firestore befragen. Der
     verbindliche Riegel ist trotzdem das `create()` unten — zwei Tabs, die
     sich gleichzeitig anmelden, kommen beide bis hierher. */
  if ((await ref.get()).exists) {
    return NextResponse.json({ granted: false, reason: 'already_claimed' });
  }

  const wanted =
    typeof body?.mustEatId === 'string' && body.mustEatId.length <= 120 ? body.mustEatId : null;

  const [{ restaurants: all, mustEats: allMustEats }, ent, unlockedIds] = await Promise.all([
    getCachedMapData({ forGrant: true }),
    resolveEntitlements(uid, identity),
    getUnlockedMustEatIds(uid),
  ]);

  // Ein leerer Katalog darf die einmalige Vergabe nicht verbrauchen.
  if (allMustEats.length === 0) {
    return NextResponse.json({ error: 'catalog_unavailable' }, { status: 503 });
  }

  /* Was das Konto schon sieht, wird nicht noch einmal vergeben: das
     öffentliche Schaufenster, gekaufte Karten, eigene Aufdeckungen. Ein Pack
     aus Karten, die der Beschenkte längst hat, ist um diese Karten kleiner. */
  const surface = await composeAccountSurface({ all, allMustEats, ent, unlockedIds });
  const alreadyHas = surface.faceUpIds;
  const pool = starterPackPool(
    allMustEats.map((m) => m._id),
    alreadyHas
  );
  const drawn = placeWantedFirst(sampleN(pool, STARTER_PACK_CARDS), pool, wanted);
  const mustEatIds = drawn;

  const doc: WithFieldValue<Entitlement> = {
    type: 'starter',
    slug: null,
    mustEatIds,
    purchasedAt: FieldValue.serverTimestamp(),
    stripeSessionId: null,
    source: 'signup',
  };

  try {
    await ref.create(doc);
  } catch (err) {
    if ((err as { code?: number }).code === 6 /* ALREADY_EXISTS */) {
      return NextResponse.json({ granted: false, reason: 'already_claimed' });
    }
    Sentry.captureException(err, { extra: { uid, source: 'starter-pack' } });
    return NextResponse.json({ error: 'write_failed' }, { status: 500 });
  }

  const res = NextResponse.json({
    granted: true,
    count: drawn.length,
    /* Die offenen Karten selbst: die Tour zeigt beim Öffnen genau die, die
       danach im Deck offen liegen — nicht irgendein Beispielgericht. */
    faceUpIds: mustEatIds,
    /* Ob das Versprechen der Anmelde-Tafel eingelöst wurde. */
    wanted: wanted !== null && mustEatIds[0] === wanted,
  });
  res.headers.set('Cache-Control', 'private, no-store');
  /* Ihre Bilder sind nicht öffentlich — die Bild-Route liefert sie nur mit
     der Capability. Dieselbe Menge, die /api/map-data jetzt setzen würde:
     alles bisher Offene plus das Pack. */
  try {
    setPremiumAccessCookie(res, [...surface.faceUpIds, ...mustEatIds], uid);
  } catch (err) {
    /* Das Pack liegt schon — ohne Cookie zeigt die Tour Beispielkarten, und
       /api/map-data setzt die Capability beim naechsten Laden. Kein 500er
       fuer ein vergebenes Pack. */
    Sentry.captureException(err, { extra: { uid, source: 'starter-pack-capability' } });
  }
  return res;
}

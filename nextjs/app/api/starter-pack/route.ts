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

function starterRef(uid: string) {
  return getAdminFirestore()
    .collection('users')
    .doc(uid)
    .collection('entitlements')
    .doc(STARTER_PACK_DOC_ID);
}

/** Nur die Cover-Auswahl speichern. Die Ziehung bleibt in ihrer ursprünglichen Reihenfolge. */
export async function PATCH(req: Request) {
  const auth = await verifyBearer(req);
  if (auth.status !== 'ok') return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  const raw = await readBody(req, 2048);
  if (raw === null) return new Response(null, { status: 413 });
  let body;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const front = body?.coverFrontId;
  if (typeof front !== 'string' || !front || front.length > 120) {
    return NextResponse.json({ error: 'invalid_card' }, { status: 400 });
  }
  const ref = starterRef(auth.uid);
  const snapshot = await ref.get();
  const pack = snapshot.data() as Entitlement | undefined;
  if (pack?.type !== 'starter' || pack.source !== 'signup' || !Array.isArray(pack.mustEatIds) || !pack.mustEatIds.includes(front)) {
    return NextResponse.json({ error: 'not_in_pack' }, { status: 400 });
  }
  if ((pack.coverFrontId ?? pack.mustEatIds[0]) !== front) {
    try {
      await ref.update({ coverFrontId: front }, { lastUpdateTime: snapshot.updateTime });
    } catch (error) {
      if ((error as { code?: number }).code === 9) {
        return NextResponse.json({ error: 'pack_changed' }, { status: 409 });
      }
      Sentry.captureException(error, { extra: { source: 'starter-cover' } });
      return NextResponse.json({ error: 'write_failed' }, { status: 500 });
    }
  }
  return new NextResponse(null, { status: 204 });
}

/**
 * Das Starter Pack einlösen und unvollständige Ziehungen bis auf 20 ergänzen.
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

  const ref = starterRef(uid);

  // Unvollständige Packs wachsen mit dem Katalog. Nur die erste Vergabe
  // startet das Onboarding, spätere Ergänzungen landen direkt im Deck.
  const snapshot = await ref.get();
  const previous = snapshot.data() as Entitlement | undefined;
  const claimed = () => NextResponse.json({ granted: false, reason: 'already_claimed' });
  if (snapshot.exists && (previous?.type !== 'starter' || previous.source !== 'signup')) {
    return claimed();
  }
  const received = new Set(previous?.mustEatIds ?? []);
  const remaining = STARTER_PACK_CARDS - received.size;
  if (remaining <= 0) return claimed();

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
  const pool = starterPackPool(
    allMustEats.map((m) => m._id),
    new Set([...surface.faceUpIds, ...received])
  );
  const drawn = placeWantedFirst(sampleN(pool, remaining), pool, wanted);
  if (previous && !drawn.length) return claimed();
  const mustEatIds = [...received, ...drawn];

  try {
    if (previous) {
      // Bei zwei zeitgleichen Anmeldungen darf nur die erste ergänzen.
      await ref.update({ mustEatIds }, { lastUpdateTime: snapshot.updateTime });
    } else {
      const doc: WithFieldValue<Entitlement> = {
        type: 'starter',
        slug: null,
        mustEatIds,
        purchasedAt: FieldValue.serverTimestamp(),
        stripeSessionId: null,
        source: 'signup',
      };
      await ref.create(doc);
    }
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code === 6 /* ALREADY_EXISTS */ || (previous && code === 9) /* FAILED_PRECONDITION */) {
      return claimed();
    }
    Sentry.captureException(err, { extra: { uid, source: 'starter-pack' } });
    return NextResponse.json({ error: 'write_failed' }, { status: 500 });
  }

  const res = NextResponse.json(
    previous
      ? { granted: false, reason: 'topped_up', count: drawn.length }
      : {
          granted: true,
          count: drawn.length,
          faceUpIds: mustEatIds,
          cardLabels: Object.fromEntries(
            allMustEats
              .filter((card) => mustEatIds.includes(card._id))
              .map(({ _id, dish, restaurant }) => [
                _id,
                [dish, restaurant.name].filter(Boolean).join(', '),
              ])
          ),
          wanted: wanted !== null && mustEatIds[0] === wanted,
        }
  );
  res.headers.set('Cache-Control', 'private, no-store');
  /* Ihre Bilder sind nicht öffentlich — die Bild-Route liefert sie nur mit
     der Capability. Dieselbe Menge, die /api/map-data jetzt setzen würde:
     alles bisher Offene plus das Pack. */
  try {
    setPremiumAccessCookie(res, [...surface.faceUpIds, ...mustEatIds], uid);
  } catch (err) {
    /* Das Pack liegt schon — ohne Cookie zeigt die Tour Rückseiten, und
       /api/map-data setzt die Capability beim naechsten Laden. Kein 500er
       fuer ein vergebenes Pack. */
    Sentry.captureException(err, { extra: { uid, source: 'starter-pack-capability' } });
  }
  return res;
}

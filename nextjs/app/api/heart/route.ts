import { readBody } from '@/lib/http/readBody';
import { NextResponse } from 'next/server';
import { envNumber } from '@/lib/env';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore } from '@/lib/firebase/admin';
import { verifyBearer } from '@/lib/firebase/bearerAuth';
import { checkWindowedRateLimit } from '@/lib/rateLimit';
import { getCachedMapData } from '@/lib/map/cached-sanity';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface HeartBody {
  restaurantId?: unknown;
  action?: unknown;
}

// Heart toggle — the single writer of both the per-user heart
// (users/{uid}/favorites/{restaurantId}) and the public aggregate
// (restaurants/{restaurantId}.heartCount). Both move in ONE transaction, gated
// on whether the user already hearts the spot, so the count tracks exactly the
// distinct (user, restaurant) hearts: one account contributes at most +1, and a
// retried or duplicate toggle can't drift the counter.
export async function POST(req: Request) {
  const auth = await verifyBearer(req);
  if (auth.status === 'missing') {
    return NextResponse.json({ error: 'auth required' }, { status: 401 });
  }
  if (auth.status === 'invalid') {
    return NextResponse.json({ error: 'invalid token' }, { status: 401 });
  }
  const { uid } = auth;
  const raw = await readBody(req, 2048);
  if (raw === null) return new Response(null, { status: 413 });
  let body: HeartBody | null;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  // Per-uid rate limit: a normal user hearts a handful of spots; only a script
  // loops. Generous so it never bites real use.
  // `allow`: ein Herz ist eine Geste, keine Ausgabe — eine Firestore-Stoerung
  // laesst den Schreibvorgang darunter ohnehin scheitern.
  const limit = await checkWindowedRateLimit(
    `heart:${uid}`,
    {
      perMinute: envNumber(process.env.HEART_LIMIT_PER_MIN, 30),
      perDay: envNumber(process.env.HEART_LIMIT_PER_DAY, 300),
    },
    'allow'
  );
  if (!limit.allowed) {
    return NextResponse.json({ error: 'rate_limited', reason: limit.reason }, { status: 429 });
  }

  const restaurantId =
    typeof body?.restaurantId === 'string' &&
    /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(body.restaurantId)
      ? body.restaurantId
      : null;
  const action = body?.action === 'add' || body?.action === 'remove' ? body.action : null;
  if (!restaurantId || !action) {
    return NextResponse.json({ error: 'restaurantId and action required' }, { status: 400 });
  }

  // Removing an existing favorite must also work after its spot is delisted.
  const restaurant = action === 'add'
    ? (await getCachedMapData()).restaurants.find((r) => r._id === restaurantId)
    : undefined;
  if (action === 'add' && !restaurant) {
    return NextResponse.json({ error: 'unknown_restaurant' }, { status: 404 });
  }

  const db = getAdminFirestore();
  const favRef = db.doc(`users/${uid}/favorites/${restaurantId}`);
  const countRef = db.doc(`restaurants/${restaurantId}`);

  const hearted = await db.runTransaction(async (tx) => {
    const exists = (await tx.get(favRef)).exists;
    if (restaurant) {
      if (exists) return true; // idempotent — already hearted, count untouched
      tx.set(favRef, {
        name: restaurant.name,
        slug: restaurant.slug,
        photo: restaurant.photo ?? '',
        district: restaurant.bezirk?.name ?? restaurant.district ?? '',
        savedAt: FieldValue.serverTimestamp(),
      });
      tx.set(
        countRef,
        {
          heartCount: FieldValue.increment(1),
          heartCountUpdatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return true;
    }
    if (!exists) return false; // idempotent — nothing to remove
    tx.delete(favRef);
    tx.set(
      countRef,
      {
        heartCount: FieldValue.increment(-1),
        heartCountUpdatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return false;
  });

  const res = NextResponse.json({ hearted });
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
}

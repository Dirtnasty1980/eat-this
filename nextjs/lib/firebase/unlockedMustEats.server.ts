// Server-only. Do not import this from a client component — firebase-admin
// pulls Node-only modules and will break the browser build.

import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore } from './admin';
import type { MapMustEat } from '@/lib/types';

function unlockedCollection(uid: string) {
  return getAdminFirestore().collection('users').doc(uid).collection('unlockedMustEats');
}

/** IDs of the must-eats this user has revealed on site. */
export async function getUnlockedMustEatIds(uid: string): Promise<Set<string>> {
  const snap = await unlockedCollection(uid).select().get();
  return new Set(snap.docs.map((d) => d.id));
}

export async function getUnlockedMustEatDates(uid: string): Promise<Map<string, number>> {
  const snap = await unlockedCollection(uid).select('firstUnlockedAt', 'unlockedAt').get();
  return new Map(snap.docs.map((doc) => [
    doc.id,
    (doc.get('firstUnlockedAt') ?? doc.get('unlockedAt'))?.toMillis?.() ?? -Infinity,
  ]));
}

/** Persist only non-sensitive reveal metadata. A replacing write deliberately
 *  removes the legacy owner-readable `dish` field if the card is re-revealed. */
export async function unlockMustEat(
  uid: string,
  mustEat: Pick<MapMustEat, '_id' | 'restaurant'>
): Promise<void> {
  const ref = unlockedCollection(uid).doc(mustEat._id);
  await getAdminFirestore().runTransaction(async (tx) => {
    const current = await tx.get(ref);
    const now = FieldValue.serverTimestamp();
    tx.set(ref, {
      restaurantId: mustEat.restaurant._id,
      firstUnlockedAt: current.get('firstUnlockedAt') ?? current.get('unlockedAt') ?? now,
      unlockedAt: now,
    });
  });
}

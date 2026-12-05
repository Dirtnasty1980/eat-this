import 'server-only';

import { resolveEntitlements } from '@/lib/firebase/entitlements';
import { getUnlockedMustEatDates } from '@/lib/firebase/unlockedMustEats.server';
import { getCachedArchivedMustEats } from '@/lib/map/cached-sanity';
import type { MapMustEat } from '@/lib/types';
import { mustEatContentKey } from './contentKey';

type Entitlements = Awaited<ReturnType<typeof resolveEntitlements>>;
type ArchivedMustEat = Awaited<ReturnType<typeof getCachedArchivedMustEats>>[number];

function wasCollected(
  { _id, retiredAt, categorySlugs }: ArchivedMustEat,
  grants: Entitlements,
  reveals: ReadonlyMap<string, number>
): boolean {
  const cutoff = Date.parse(retiredAt);
  return (
    (reveals.get(_id) ?? Infinity) < cutoff ||
    (grants.cardGrantedAt.get(_id) ?? Infinity) < cutoff ||
    (grants.packGrantedAt.get('all-berlin') ?? Infinity) < cutoff ||
    (categorySlugs ?? []).some(
      (slug) => slug !== null && (grants.packGrantedAt.get(slug) ?? Infinity) < cutoff
    )
  );
}

export async function getCollectedArchivedMustEats(
  uid: string,
  ent: Entitlements,
  reveals: ReadonlyMap<string, number>
): Promise<MapMustEat[]> {
  const archived = await getCachedArchivedMustEats();
  if (archived.length === 0) return [];
  const grants = ent.isAdmin ? await resolveEntitlements(uid) : ent;
  return archived.flatMap((card) => {
    if (!wasCollected(card, grants, reveals)) return [];
    const { _id, cardVersion, order, restaurant } = card;
    return [{ _id, cardVersion, order, restaurant, archived: true }];
  });
}

export async function getCollectedArchivedMustEatContentKey(
  uid: string,
  id: string
): Promise<string | null> {
  const card = (await getCachedArchivedMustEats()).find((candidate) => candidate._id === id);
  if (!card) return null;
  const [grants, reveals] = await Promise.all([
    resolveEntitlements(uid),
    getUnlockedMustEatDates(uid),
  ]);
  return wasCollected(card, grants, reveals) ? mustEatContentKey(card._id, card.cardVersion) : null;
}

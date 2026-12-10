import type { BearerAuth } from '@/lib/firebase/bearerAuth';
import { resolveEntitlements } from '@/lib/firebase/entitlements';
import { getUnlockedMustEatIds } from '@/lib/firebase/unlockedMustEats.server';
import { getCachedMapData } from '@/lib/map/cached-sanity';
import { composeAccountSurface } from '@/lib/map/visible-restaurants.server';
import { composeRevealedMustEats } from '@/lib/map/revealed-must-eats';
import { CATALOG } from '@/lib/stripe-catalog';

export type PackCoverage = Record<string, { total: number; additional: number }>;

export async function packCoverage(
  account: Extract<BearerAuth, { status: 'ok' }> | null,
  forGrant = false,
): Promise<PackCoverage> {
  const [{ restaurants: all, mustEats: allMustEats }, ent, unlockedIds] = await Promise.all([
    getCachedMapData({ forGrant }),
    account && resolveEntitlements(account.uid, account.identity),
    account && getUnlockedMustEatIds(account.uid),
  ]);
  const open = ent && unlockedIds
    ? (await composeAccountSurface({ all, allMustEats, ent, unlockedIds })).faceUpIds
    : composeRevealedMustEats(allMustEats);
  const tags = new Map(all.map((r) => [r._id, new Set(r.categories?.map((c) => c.slug))]));
  const coverage: PackCoverage = {};
  for (const pack of Object.values(CATALOG)) {
    const cards = allMustEats.filter((m) => !pack.slug || tags.get(m.restaurant._id)?.has(pack.slug));
    coverage[pack.packId] = {
      total: cards.length,
      additional: cards.filter((m) => !open.has(m._id)).length,
    };
  }
  return coverage;
}

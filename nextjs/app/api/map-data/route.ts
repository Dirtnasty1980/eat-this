import { NextResponse } from 'next/server';
import { verifyBearer } from '@/lib/firebase/bearerAuth';
import { resolveEntitlements } from '@/lib/firebase/entitlements';
import { getCachedMapData } from '@/lib/map/cached-sanity';
import { composeAccountSurface } from '@/lib/map/visible-restaurants.server';
import { stripCoveredMustEats } from '@/lib/map/stripCoveredMustEats';
import { getUnlockedMustEatDates, getUnlockedMustEatIds } from '@/lib/firebase/unlockedMustEats.server';
import { getCollectedArchivedMustEats } from '@/lib/must-eat/archive.server';
import { hydrateAuthorizedMustEats } from '@/lib/must-eat/private-store';
import { clearPremiumAccessCookie, setPremiumAccessCookie } from '@/lib/must-eat/premium-access';

// Per-user response. Disable framework-level caching; the expensive Sanity
// fetch is shared via the module-level cache in cached-sanity.ts.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  // A missing, expired or invalid token means an anonymous caller.
  const auth = await verifyBearer(req);
  const uid = auth.status === 'ok' ? auth.uid : null;
  const identity = auth.status === 'ok' ? auth.identity : {};

  const includeAlbum = uid !== null && new URL(req.url).searchParams.get('album') === '1';
  const [ent, reveals, { restaurants: all, mustEats: allMustEats, categories }] =
    await Promise.all([
      resolveEntitlements(uid, identity),
      // On-site reveals — they keep their must-eats face-up in the payload.
      includeAlbum
        ? getUnlockedMustEatDates(uid)
        : uid ? getUnlockedMustEatIds(uid) : new Set<string>(),
      getCachedMapData({ forGrant: uid !== null }),
    ]);

  // Welche KARTEN offen liegen, entscheidet composeAccountSurface — dieselbe
  // Ableitung, die auch die oeffentliche Deck-Seite benutzt. Die Spots selbst
  // sind fuer jeden dieselben, der Stapel auch — mit und ohne Konto. Diese
  // Route formt daraus nur noch die Antwort.
  const unlockedIds = reveals instanceof Map ? new Set(reveals.keys()) : reveals;
  const surface = await composeAccountSurface({ all, allMustEats, ent, unlockedIds });

  if (surface.fullCatalog && !uid) {
    return NextResponse.json({ error: 'auth required' }, { status: 401 });
  }

  const [hydratedMustEats, archivedMustEats] = await Promise.all([
    hydrateAuthorizedMustEats(allMustEats, surface.faceUpIds),
    includeAlbum && reveals instanceof Map
      ? getCollectedArchivedMustEats(uid, ent, reveals).then((cards) =>
          hydrateAuthorizedMustEats(cards, new Set(cards.map(({ _id }) => _id)))
        )
      : Promise.resolve([]),
  ]);

  const res = NextResponse.json({
    restaurants: surface.restaurants,
    mustEats: surface.fullCatalog
      ? hydratedMustEats
      : stripCoveredMustEats(hydratedMustEats, surface.faceUpIds),
    ...(includeAlbum ? { archivedMustEats } : {}),
    categories,
    totalCount: all.length,
    revealedMustEatIds: Array.from(surface.faceUpIds),
    fullCatalog: surface.fullCatalog,
  });
  res.headers.set('Cache-Control', 'private, no-store');
  if (uid) {
    setPremiumAccessCookie(res, surface.faceUpIds, uid);
  } else {
    clearPremiumAccessCookie(res);
  }
  return res;
}

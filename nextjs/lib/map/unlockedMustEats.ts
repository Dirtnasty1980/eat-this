/** The face-up must-eat set — mirrors the map exactly.
 *  Anonymous: the server-revealed set only — the 10 curated cards
 *  (see `composeRevealedMustEats`).
 *  Signed-in: stored Firestore unlocks ∪ server-authorized face-up set
 *  (public demos, purchases and all-Berlin). Everything else stays face-down
 *  until revealed on site (50 m proximity).
 *
 *  This is the single source of truth for "which must-eats render face-up"
 *  across the map, the /must-eats gallery and the profile collection. */
export function resolveUnlockedMustEatIds(args: {
  uid: string | null;
  storedUnlockedIds: Set<string>;
  revealedMustEatIds: Set<string>;
  /** The server-computed anon face-up set — "publicly face-up means face-up
   *  everywhere", so it's unioned in for signed-in users too. Ids not present
   *  in the consumer's dataset are inert. Compute it from
   *  `getInitialAnonMapData()`. */
  publicFaceUpIds?: Set<string>;
}): Set<string> {
  const { uid, storedUnlockedIds, revealedMustEatIds, publicFaceUpIds } = args;
  const out = uid
    ? new Set<string>([...storedUnlockedIds, ...revealedMustEatIds])
    : new Set<string>(revealedMustEatIds);
  if (publicFaceUpIds) for (const id of publicFaceUpIds) out.add(id);
  return out;
}

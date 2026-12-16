// Server-only. Do not import this from a client component — firebase-admin
// pulls Node-only modules and will break the browser build.

import { getAdminFirestore } from './admin';

export interface Entitlement {
  /** 'starter' ist kein Kauf, sondern das, was eine Anmeldung mitbringt —
   *  Karten, keine Kategorie und nicht die ganze Stadt. Es traegt seinen
   *  Bestand allein in `mustEatIds`, die reduceEntitlements wie jeden anderen
   *  vereinigt. Siehe app/api/starter-pack/route.ts. */
  type: 'category' | 'all-berlin' | 'starter';
  slug: string | null;
  /** Karten, die offen liegen. */
  mustEatIds: string[];
  /** Vorderste Karte des Starter-Packs beim Wechsel ins Album. */
  coverFrontId?: string;
  purchasedAt: FirebaseFirestore.Timestamp;
  stripeSessionId: string | null;
  source: 'stripe' | 'manual' | 'signup';
}

interface ResolvedEntitlements {
  isAdmin: boolean;
  hasAllBerlin: boolean;
  /** Gekaufte Kategorien. Sie werden LIVE gegen den Katalog aufgeloest, damit
   *  eine spaeter erscheinende Karte in einem gekauften Pack mitkommt — der
   *  `mustEatIds`-Schnappschuss unten haelt nur fest, was es beim Kauf gab. */
  categorySlugs: Set<string>;
  /** Einzelkarten: der Kauf-Schnappschuss und die Karten aus Einladungen. */
  mustEatIds: Set<string>;
  cardGrantedAt: Map<string, number>;
  packGrantedAt: Map<string, number>;
}

const EMPTY_RESOLVED = (): ResolvedEntitlements => ({
  isAdmin: false,
  hasAllBerlin: false,
  categorySlugs: new Set(),
  mustEatIds: new Set(),
  cardGrantedAt: new Map(),
  packGrantedAt: new Map(),
});

function rememberEarliest(grants: Map<string, number>, key: string, time: number) {
  grants.set(key, Math.min(grants.get(key) ?? Infinity, time));
}

// Pure reducer — exported separately so it's testable without mocking Firestore.
// `bonuses` carries the cards a referral awarded; they union into the same set
// a purchase writes, because a card is a card wherever it came from.
export function reduceEntitlements(
  docs: Entitlement[],
  bonuses: { mustEatIds?: string[]; createdAt?: FirebaseFirestore.Timestamp }[] = []
): ResolvedEntitlements {
  const out = EMPTY_RESOLVED();
  for (const data of docs) {
    if (data.type === 'all-berlin') {
      out.hasAllBerlin = true;
    } else if (data.type === 'category' && data.slug) {
      out.categorySlugs.add(data.slug);
    }
    const grantedAt = data.purchasedAt?.toMillis?.();
    const pack = data.type === 'all-berlin' ? data.type : data.type === 'category' ? data.slug : null;
    if (pack && grantedAt !== undefined) rememberEarliest(out.packGrantedAt, pack, grantedAt);
    for (const id of data.mustEatIds ?? []) {
      out.mustEatIds.add(id);
      // Ältere Einträge ohne Zeitstempel belegen nur die ausdrücklich gewährten Karten.
      rememberEarliest(out.cardGrantedAt, id, grantedAt ?? -Infinity);
    }
  }
  for (const b of bonuses) {
    for (const id of b.mustEatIds ?? []) {
      out.mustEatIds.add(id);
      rememberEarliest(out.cardGrantedAt, id, b.createdAt?.toMillis?.() ?? -Infinity);
    }
  }
  return out;
}

export function isAdminEmail(email: string | null): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

// Identity attributes derived from a verified Firebase ID token (or, for
// server-side lookups, from a UserRecord). These drive the admin decision.
export interface TokenIdentity {
  email?: string | null;
  // From the ID token's `email_verified` claim / UserRecord.emailVerified.
  emailVerified?: boolean;
  // The `admin` custom claim, set out-of-band for trusted operators
  // (see scripts/set-admin-claims.ts).
  admin?: boolean;
}

// Authoritative admin check. SECURITY: never trust the `email` claim on its
// own — Email/Password and unverified signups let a caller pick an arbitrary
// (unverified) email, which would otherwise hand them admin + all-berlin.
// Admin is granted only via the `admin` custom claim, or a *verified* email
// present in ADMIN_EMAILS (kept as a bootstrap path so the operator keeps
// access before claims are provisioned — Google / magic-link both yield
// email_verified === true).
export function isAdminToken(id: TokenIdentity): boolean {
  if (id.admin === true) return true;
  return id.emailVerified === true && isAdminEmail(id.email ?? null);
}

// Firestore-reading wrapper. Anonymous users (uid === null) get an empty
// resolved view: sie sehen die ganze Karte, nur eben keine eigenen Karten.
export async function resolveEntitlements(
  uid: string | null,
  identity: TokenIdentity = {}
): Promise<ResolvedEntitlements> {
  if (!uid) return EMPTY_RESOLVED();

  if (isAdminToken(identity)) {
    return { ...EMPTY_RESOLVED(), isAdmin: true, hasAllBerlin: true };
  }

  const userRef = getAdminFirestore().collection('users').doc(uid);
  const [entSnap, bonusSnap] = await Promise.all([
    userRef.collection('entitlements').get(),
    userRef.collection('referralBonuses').get(),
  ]);

  const docs = entSnap.docs.map((d) => d.data() as Entitlement);
  const bonuses = bonusSnap.docs.map((d) =>
    d.data() as { mustEatIds?: string[]; createdAt?: FirebaseFirestore.Timestamp }
  );
  return reduceEntitlements(docs, bonuses);
}

/**
 * Gehoert dieses Restaurant zu einer gekauften Kategorie?
 *
 * Ein gemeinsames Tag reicht: ein Spot, der `lunch` und `breakfast` traegt,
 * kommt in beiden Packs vor. Dieselbe Regel zaehlt `packContentsQuery` fuer die
 * Zahl auf der Pack-Karte; laufen die beiden auseinander, ist die Zahl falsch,
 * und ein Kaeufer kann es nachpruefen. Entschieden werden hier die Karten
 * dieses Spots, nicht ob er auf der Map steht.
 */
export function ownsCategoryOf(
  r: { categories?: { slug: string }[] },
  ent: Pick<ResolvedEntitlements, 'categorySlugs'>
): boolean {
  return r.categories?.some((c) => ent.categorySlugs.has(c.slug)) ?? false;
}

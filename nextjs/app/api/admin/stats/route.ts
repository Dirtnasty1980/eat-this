import { surfaceForPath, summarizeInsightHeat, type InsightDoc } from '@/lib/analytics/engagement';
import { insightHeatId } from '@/lib/analytics/engagement.server';
import type { VitalDoc } from '@/lib/analytics/webVitals';
import type { Auth } from 'firebase-admin/auth';
import { FieldPath, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import {
  parseRange,
  sinceDay,
  summarize,
  summarizeAccounts,
  summarizeDeck,
  type AccountRecord,
  type Accounts,
  type CheckoutRecord,
  type DailyDoc,
  type Deck,
  type Live,
  type PurchaseRecord,
  type Range,
  type ReferralRecord,
  type RevealRecord,
} from '@/lib/admin/stats.server';
import { loadSearch } from '@/lib/admin/searchConsole.server';
import { berlinDay } from '@/lib/analytics/visitorHash';
import { summarizeHome, type HomeDoc } from '@/lib/analytics/homeHeat';
import { getAdminAuth, getAdminFirestore } from '@/lib/firebase/admin';
import { verifyBearer } from '@/lib/firebase/bearerAuth';
import { isAdminEmail, isAdminToken } from '@/lib/firebase/entitlements';
import { getCachedMapData } from '@/lib/map/cached-sanity';

/**
 * Die Leseseite des eigenen Zählers (app/api/count/route.ts),
 * plus Konten, Karten, Umsatz (Firebase Auth, Firestore), der Katalog (Sanity),
 * und die Google-Suche (Search Console) daneben.
 *
 * Nur Admins: die Tagesdokumente tragen zwar keine personenbezogenen Daten
 * (der Besucher-Hash liegt in `analytics_seen` und wird hier nie angefasst),
 * aber Umsatz- und Trichterzahlen des ganzen Angebots gehören niemandem sonst.
 *
 * Zeitraum: `?days=7` (endet gestern) oder `?from=2026-08-21&to=2026-09-06`.
 * Höchstens 365 Tage; die Vorperiode ist immer gleich lang und liegt direkt
 * davor.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/** Kalendertag (Berlin) eines Auth-Zeitstempels oder Firestore-Timestamps. */
function dayOf(value: string | Timestamp | undefined | null): string | null {
  if (!value) return null;
  const date = typeof value === 'string' ? new Date(value) : value.toDate();
  return Number.isNaN(date.getTime()) ? null : berlinDay(date);
}

/** Das Konto, dem ein Dokument unter users/<uid>/… gehört. */
function ownerOf(doc: { ref: { parent: { parent: { id: string } | null } } }): string {
  return doc.ref.parent.parent?.id ?? '';
}

/**
 * Konten aus Firebase Auth, nicht aus `users/`: Dort liegen Seed-Dokumente, die
 * nie ein Konto waren. Admin- und Test-Konten fallen raus (`isOwnAccount`),
 * sonst ist der Betreiber jeden Tag das aktive Konto, und seine Testkäufe wären
 * Umsatz. Alles Weitere (Starter Packs, Käufe, Aufdeckungen vor Ort,
 * Einladungen, Checkout-Versuche) kommt aus den Unter-Sammlungen, über
 * Collection-Group-Abfragen ohne Filter; die brauchen keinen Index.
 *
 * Alles hier ist klein (zweistellige Kontenzahl, dreistellige Dokumente) und
 * wird bei jedem Aufruf frisch gelesen; ein Cache wäre mehr Code als Nutzen.
 */
/**
 * Konten, die nicht in die Zahlen gehören: der Admin und die Test-Konten des
 * Betreibers. Lokales `next dev` meldet sich gegen das PRODUKTIONS-Firebase
 * an — jedes Konto, das beim Testen entsteht, stand sonst als Anmeldung,
 * Starter Pack oder Aufdeckung im Brett. `STATS_EXCLUDE_EMAILS` ist bewusst
 * nicht `ADMIN_EMAILS`: dort einzutragen hiesse, dem Test-Konto Admin-Rechte
 * zu geben.
 */
function isOwnAccount(email: string | null): boolean {
  if (isAdminEmail(email)) return true;
  if (!email) return false;
  return (process.env.STATS_EXCLUDE_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

async function loadAccounts(
  auth: Auth,
  db: Firestore,
  range: Range,
  today: string
): Promise<Accounts> {
  const accountByUid = new Map<string, AccountRecord>();
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) {
      if (user.customClaims?.admin === true || isOwnAccount(user.email ?? null)) continue;
      accountByUid.set(user.uid, {
        createdDay: dayOf(user.metadata.creationTime) ?? '',
        lastActiveDay: dayOf(user.metadata.lastRefreshTime ?? user.metadata.lastSignInTime),
        provider: user.providerData.some((p) => p.providerId === 'google.com') ? 'google' : 'email',
        favorites: 0,
        starterPack: false,
        reveals: 0,
        referrals: 0,
        purchases: 0,
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);

  const [favorites, entitlements, attempts, unlocked, bonuses] = await Promise.all([
    db.collectionGroup('favorites').select().get(),
    db.collectionGroup('entitlements').get(),
    db.collectionGroup('stripeCheckoutAttempts').get(),
    db.collectionGroup('unlockedMustEats').get(),
    db.collectionGroup('referralBonuses').get(),
  ]);

  // Nur Dokumente, deren Konto oben steht, zaehlen — auch fuer die Summen.
  // Sonst stehen die Testkaeufe und Aufdeckungen des Betreibers im Umsatz,
  // und die Seed-Dokumente unter users/ ohne Konto in den Karten.
  const owned = <T extends { ref: { parent: { parent: { id: string } | null } } }>(
    docs: T[]
  ): { doc: T; account: AccountRecord }[] =>
    docs.flatMap((doc) => {
      const account = accountByUid.get(ownerOf(doc));
      return account ? [{ doc, account }] : [];
    });

  for (const { account } of owned(favorites.docs)) account.favorites += 1;

  // Die Versuche behalten auch nach Zahlung den Status „open“. Nur eine
  // Freischaltung für dasselbe Konto, Pack und dieselbe Sitzung belegt den Kauf.
  const receipts = new Map<AccountRecord, Map<string, string>>();
  const purchases: PurchaseRecord[] = owned(entitlements.docs).map(({ doc, account }) => {
    const data = doc.data() as {
      purchasedAt?: Timestamp;
      source?: string;
      stripeSessionId?: unknown;
      type?: string;
    };
    // `source` fehlte in aelteren Dokumenten; die Stripe-Sitzung ist der
    // sichere Beleg fuer „bezahlt".
    const source = data.stripeSessionId ? 'stripe' : (data.source ?? 'manual');
    const starter = data.type === 'starter';
    if (starter) account.starterPack = true;
    else if (source === 'stripe') {
      account.purchases += 1;
      if (typeof data.stripeSessionId === 'string' && data.stripeSessionId) {
        const packs = receipts.get(account) ?? new Map<string, string>();
        packs.set(doc.id, data.stripeSessionId);
        receipts.set(account, packs);
      }
    }
    return { day: dayOf(data.purchasedAt) ?? '', source, starter, packId: doc.id };
  });

  const checkouts: CheckoutRecord[] = owned(attempts.docs).map(({ doc, account }) => {
    const data = doc.data() as { createdAt?: Timestamp; sessionId?: string };
    const matched = data.sessionId && receipts.get(account)?.get(doc.id) === data.sessionId;
    return {
      day: dayOf(data.createdAt) ?? '',
      status: matched ? 'completed' : 'open',
      packId: doc.id,
    };
  });

  const reveals: RevealRecord[] = owned(unlocked.docs).map(({ doc, account }) => {
    const data = doc.data() as { firstUnlockedAt?: Timestamp; unlockedAt?: Timestamp };
    account.reveals += 1;
    return { day: dayOf(data.firstUnlockedAt ?? data.unlockedAt) ?? '' };
  });

  const referrals: ReferralRecord[] = owned(bonuses.docs).map(({ doc, account }) => {
    const data = doc.data() as { createdAt?: Timestamp; source?: string };
    const source = data.source ?? '';
    if (source === 'invited') account.referrals += 1;
    return { day: dayOf(data.createdAt) ?? '', source };
  });

  return summarizeAccounts(
    { accounts: [...accountByUid.values()], purchases, reveals, referrals, checkouts },
    range.start,
    range.end,
    today
  );
}

/** „Gerade aktiv": Besucher der letzten 30 Minuten. */
const ACTIVE_WINDOW_MINUTES = 30;

/**
 * Besucher mit einem Beacon in den letzten 30 Minuten: Pruefwerte in
 * `analytics_seen`, deren `lastSeenAt` im Fenster liegt (gesetzt von
 * app/api/count/route.ts). Eine Zaehl-Abfrage, kein Dokument wird gelesen —
 * der Pruefwert verlaesst Firestore nie.
 *
 * Der Pruefwert wechselt um Mitternacht,
 * kurz danach steht dieselbe Person fuer bis zu 30 Minuten doppelt drin.
 */
async function loadLive(db: Firestore): Promise<Live | null> {
  try {
    const since = Date.now() - ACTIVE_WINDOW_MINUTES * 60_000;
    const snapshot = await db
      .collection('analytics_seen')
      .where('lastSeenAt', '>=', Timestamp.fromMillis(since))
      .count()
      .get();
    return {
      activeNow: snapshot.data().count,
      minutes: ACTIVE_WINDOW_MINUTES,
      at: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Der Katalog aus Sanity — darf fehlen, ohne das Brett zu reissen. */
async function loadDeck(): Promise<Deck | null> {
  try {
    return summarizeDeck(await getCachedMapData());
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  // Bewusst 404 für jeden, der kein Admin ist — auch ohne oder mit
  // ungültigem Token. Ein 401 verriete schon, dass es den Endpunkt gibt.
  const notFound = () =>
    NextResponse.json({ error: 'not found' }, { status: 404, headers: NO_STORE });

  const auth = await verifyBearer(request);
  if (auth.status !== 'ok' || !isAdminToken(auth.identity)) return notFound();

  const db = getAdminFirestore();
  const params = new URL(request.url).searchParams;
  if (params.get('only') === 'orders') {
    const [guest, withdrawals, unsent] = await Promise.all([
      // Auch Altbestände unter users/*/packs haben diesen Sammlungsnamen.
      // Für die Zuordnung reicht der Pfad, es werden keine Felder gelesen.
      db.collectionGroup('packs').select().get(),
      db.collection('_withdrawals').where('state', '==', 'open').count().get(),
      db.collection('_withdrawals').where('mailed', '==', false).count().get(),
    ]);
    return NextResponse.json(
      {
        pendingGuest: guest.docs.filter((doc) =>
          /^_pendingGuestPacks\/[^/]+\/packs\/[^/]+$/.test(doc.ref.path)
        ).length,
        open: withdrawals.data().count,
        unsent: unsent.data().count,
      },
      { headers: NO_STORE }
    );
  }
  // Nur die Live-Zahl — das Brett fragt sie jede Minute nach, ohne das ganze
  // Fenster neu zu rechnen.
  if (params.get('only') === 'live') {
    return NextResponse.json({ live: await loadLive(db) }, { headers: NO_STORE });
  }

  const today = berlinDay();
  const range = parseRange(params, today);

  if (params.get('only') === 'keywords') {
    return NextResponse.json({ search: await loadSearch(range) }, { headers: NO_STORE });
  }

  // Scrolltiefe und Klicks der Startseite — nur für ihren Reiter, und
  // für genau denselben gewählten Zeitraum wie die übrigen Berichte.
  if (params.get('only') === 'home') {
    const home = await db
      .collection('analytics_home')
      .where(FieldPath.documentId(), '>=', range.start)
      .where(FieldPath.documentId(), '<=', range.end)
      .get();
    const docs: HomeDoc[] = home.docs.map((doc) => ({
      ...(doc.data() as Omit<HomeDoc, 'day'>),
      day: doc.id,
    }));
    return NextResponse.json({ home: summarizeHome(docs) }, { headers: NO_STORE });
  }

  if (params.get('only') === 'heat') {
    const path = params.get('path');
    const surface = surfaceForPath(path);
    const device = params.get('device') === 'desktop' ? 'desktop' : 'phone';
    if (!path || !surface || surface === 'map')
      return NextResponse.json({ error: 'invalid page' }, { status: 400, headers: NO_STORE });
    const snapshot = await db
      .collection('analytics_heat')
      .doc(insightHeatId(path))
      .collection('days')
      .where(FieldPath.documentId(), '>=', range.start)
      .where(FieldPath.documentId(), '<=', range.end)
      .get();
    return NextResponse.json(
      {
        heat: summarizeInsightHeat(
          snapshot.docs.map((doc) => doc.data()),
          device
        ),
      },
      { headers: NO_STORE }
    );
  }

  // Doppelt so weit zurück wie angefragt: die zweite Hälfte ist der gewählte
  // Zeitraum, die erste die gleich lange Periode davor, gegen die verglichen
  // wird. Ein Dokument pro Tag — auch bei 365 Tagen sind das zwei kleine
  // Seiten, keine Abfrage, die sich zu teilen lohnte.
  //
  // Bereichsfilter über die Dokument-ID — die IST der Tag (YYYY-MM-DD,
  // lexikografisch = chronologisch). Ein `orderBy(documentId, 'desc')` wäre
  // naheliegender, verlangt aber einen zusammengesetzten Index; ein reiner
  // Bereichsfilter auf `__name__` kommt ohne aus.
  //
  // Search Console und Katalog laufen nebenher und dürfen scheitern: ihre
  // Antwort ist entweder Zahlen oder der Grund, nie ein 500 fürs ganze Brett.
  const [snapshot, accounts, search, deck, live, engagement, vitals] = await Promise.all([
    db
      .collection('analytics_daily')
      .where(FieldPath.documentId(), '>=', sinceDay(range.days * 2, range.end))
      .where(FieldPath.documentId(), '<=', range.end)
      .get(),
    loadAccounts(getAdminAuth(), db, range, today).catch(() => null),
    loadSearch(range),
    loadDeck(),
    loadLive(db),
    db
      .collection('analytics_engagement')
      .where(FieldPath.documentId(), '>=', range.start)
      .where(FieldPath.documentId(), '<=', range.end)
      .get(),
    db
      .collection('analytics_vitals')
      .where(FieldPath.documentId(), '>=', range.start)
      .where(FieldPath.documentId(), '<=', range.end)
      .get(),
  ]);

  const all: DailyDoc[] = snapshot.docs.map((doc) => ({
    ...(doc.data() as Omit<DailyDoc, 'day'>),
    // Das Feld `day` steht zwar in jedem Dokument, die ID ist aber die Quelle,
    // nach der geschnitten wurde — sonst könnten Zeitraum und Beschriftung
    // auseinanderlaufen.
    day: doc.id,
  }));

  const current = all.filter((doc) => doc.day >= range.start);
  const previous = all.filter((doc) => doc.day < range.start);

  return NextResponse.json(
    summarize(current, previous, {
      today,
      range: { start: range.start, end: range.end },
      accounts,
      search: search?.ok ? { ...search, data: { ...search.data, keywordHistory: [] } } : search,
      deck,
      live,
      insights: engagement.docs.map((doc) => ({ ...doc.data(), day: doc.id }) as InsightDoc),
      vitals: vitals.docs.map((doc) => ({ ...doc.data(), day: doc.id }) as VitalDoc),
    }),
    { headers: NO_STORE }
  );
}

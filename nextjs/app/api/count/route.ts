import { readBody } from '@/lib/http/readBody';
import { channelOf } from '@/lib/analytics/channels';
import { NextResponse } from 'next/server';
import { parseInsight } from '@/lib/analytics/engagement';
import { writeInsight } from '@/lib/analytics/engagement.server';
import { parseVital } from '@/lib/analytics/webVitals';
import { FieldValue, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { getAdminFirestore } from '@/lib/firebase/admin';
import { clientIpFromXff } from '@/lib/clientIp';
import { isKnownCrawlerIp } from '@/lib/analytics/crawlerIps.server';
import { isExcludedAnalyticsIp } from '@/lib/analytics/excludedIps.server';
import { isAutomated } from '@/lib/analytics/botFilter';
import {
  hasNoCountCookie,
  isLocalAnalyticsHost,
  isLocalAnalyticsUrl,
} from '@/lib/analytics/noCount';
import { berlinDay, countSalt, visitorHash } from '@/lib/analytics/visitorHash';
import { pathKey } from '@/lib/analytics/pathKey';
import {
  dayKeys,
  keyWithinBudget,
  OVERFLOW_HOST,
  OVERFLOW_PATH,
} from '@/lib/analytics/dayKeyBudget';
import { checkWindowedRateLimit } from '@/lib/rateLimit';
import {
  homeTargetKeys,
  homeTargetWithinBudget,
  parseHomeBeacon,
  type HomeBeacon,
} from '@/lib/analytics/homeHeat';

/**
 * The site's own measurement, and its only one.
 *
 * Why it needs no banner: TDDDG 25 asks for consent to STORE or READ information
 * on someone's device. This endpoint does neither - the client sends what the
 * request already carries and touches no cookie, no localStorage, no
 * sessionStorage, no fingerprint. What remains is the IP, which is personal data
 * under the GDPR and rides on Art. 6(1)(f): no cross-site profile, never stored
 * raw, named in the privacy policy, and refusable.
 *
 * Same-origin on purpose, like the Sentry tunnel at /monitoring: no third-party
 * host, so no connect-src entry, and ad blockers have nothing to match on.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Events worth a counter. An unknown name is dropped, not stored: this endpoint
 * is unauthenticated, and without an allowlist anyone could grow the day
 * document one invented key at a time.
 *
 * Dieselbe Gefahr gilt für `paths`, `entryPaths`, `continuations` und
 * `referrers`. Die haben ihren eigenen Riegel: lib/analytics/pathKey.ts lässt
 * nur echte Routen durch, lib/analytics/dayKeyBudget.ts deckelt, wie viele es
 * werden.
 */
const EVENTS = new Set([
  'begin_checkout',
  'checkout_already_owned',
  'checkout_error',
  'login',
  'login_link_sent',
  'login_start',
  // `login_start`, aufgefaechert nach `method` (lib/analytics.ts,
  // qualifiedCountName): die beiden echten Anmeldewege …
  'login_start_google',
  'login_start_email_link',
  // … und die Anlaesse, die das Anmeldeformular oeffnen — eine verdeckte
  // Karte im Startseiten-Teaser, die Starter-Pack-Tafel im Karten-Sheet.
  'login_start_home_covered_card',
  'login_start_starter_pack_banner',
  'login_view',
  // `login_view`, aufgefaechert nach dem Anlass, den das Formular zeigt
  // (LoginPanel): Starter Pack, angetippte Karte, Herz auf einem Spot.
  'login_view_pack',
  'login_view_card',
  'login_view_heart',
  'map_location_invite_accepted',
  'map_location_invite_shown',
  'map_opened',
  'map_view_toggle',
  'must_eat_opened',
  'must_eat_reveal_attempt',
  // `must_eat_reveal_attempt`, aufgefaechert nach `result`
  // (useMustEatDetailState.ts).
  'must_eat_reveal_login_required',
  'must_eat_reveal_location_requested',
  'must_eat_reveal_location_missing',
  'must_eat_reveal_too_far',
  'must_eat_reveal_unlocked',
  'must_eat_reveal_failed',
  'purchase',
  'restaurant_maps_clicked',
  'restaurant_menu_clicked',
  'restaurant_opened',
  'restaurant_reservation_clicked',
  'share',
  'sign_up',
  // Das Starter Pack (20 Karten) ist eingeloest — die Antwort der Route
  // /api/starter-pack, gezaehlt im ReferralToastListener. Einmal pro Konto.
  'starter_pack_granted',
  'view_item',
]);

const MAX_BODY = 1024;
/** Laenger ist kein Browser. */
const UA_MAX = 300;
const DAY_MS = 86_400_000;

/** Two days, not one: a visit just before midnight must still dedupe against
 *  the same person a minute later, and TTL deletion is best-effort anyway. */
const SEEN_TTL_MS = 2 * DAY_MS;

/** Je Besucher — Zweck ist Fairness zwischen Geraeten hinter einer Adresse. */
const RATE_LIMITS = { perMinute: 90, perDay: 3000 };
/**
 * Je Adresse, ohne User-Agent: der Riegel darueber haengt am Besucher-Hash, in
 * den `body.ua` eingeht, und liesse sich mit wechselnden UA-Strings umgehen.
 * Grosszuegig, weil hinter einer Carrier-NAT viele echte Leute sitzen.
 */
const IP_RATE_LIMITS = { perMinute: 240, perDay: 6000 };

/**
 * Vermerkt am Pruefwert, wann dieser Besucher zuletzt etwas getan hat — die
 * Grundlage fuer „gerade aktiv" (letzte 30 Minuten) in /admin/stats. Nur die
 * Zeit, nie die Seite: welche Seite jemand ansah, wird weiterhin mit keinem
 * Pruefwert verknuepft.
 *
 * `update`, nicht `set`: ein Ereignis, das vor dem ersten Seitenaufruf
 * eintrifft, darf das Dokument nicht anlegen — sonst schluege der `create`
 * des Seitenaufrufs fehl und der Besucher fehlte im Tagesstand.
 */
async function markActive(seen: DocumentReference): Promise<void> {
  try {
    await seen.update({ lastSeenAt: Timestamp.fromMillis(Date.now()) });
  } catch {
    // Noch kein Seitenaufruf heute, oder Firestore gestoert — beides harmlos.
  }
}

type Body = {
  path?: unknown;
  referrer?: unknown;
  event?: unknown;
  from?: unknown;
  ua?: unknown;
} & Record<string, unknown>;

/** Nur diese Pfade tragen Scroll- und Klick-Beacons: die Startseite in beiden
 *  Sprachen. */
const HOME_PATHS = new Set(['/', '/en']);

/** Summen fuer Scrolltiefe und Klicks der Startseite (lib/analytics/homeHeat.ts). */
async function homeUpdate(
  beacon: HomeBeacon,
  day: string,
  ref: DocumentReference
): Promise<Record<string, unknown>> {
  const inc = FieldValue.increment(1);
  const { device } = beacon;
  if (beacon.kind === 'view')
    return { day, views: { [device]: inc }, cumulativeDepth: { [device]: { '0': inc } } };
  if (beacon.kind === 'progress')
    return {
      day,
      ...(beacon.depths.length > 0 && {
        cumulativeDepth: {
          [device]: Object.fromEntries(beacon.depths.map((depth) => [String(depth), inc])),
        },
      }),
      ...(beacon.reached.length > 0 && {
        reached: { [device]: Object.fromEntries(beacon.reached.map((section) => [section, inc])) },
      }),
    };
  const update: Record<string, unknown> = {
    day,
    heat: { [device]: { [beacon.section]: { [beacon.cell]: inc } } },
  };
  if (beacon.target) {
    // Die Ziele sind freie Schluessel (Beschriftungen) — derselbe Deckel wie
    // im Tagesdokument, siehe lib/analytics/dayKeyBudget.ts.
    const known = await homeTargetKeys(day, async () => (await ref.get()).data());
    const target = homeTargetWithinBudget(known, device, beacon.section, beacon.target);
    update.clicks = { [device]: { [beacon.section]: { [target]: inc } } };
  }
  return update;
}

/**
 * Der User-Agent aus dem Body: die App-Hosting-Edge ersetzt den Header
 * (lib/analytics.ts, `userAgent()`), sodass `isAutomated` daran keinen Bot
 * erkennt. Der Header bleibt Rueckfall fuer Umgebungen, die ihn durchreichen
 * (lokal, Tests).
 */
function userAgentOf(body: Body, header: string | null): string | null {
  if (typeof body.ua === 'string' && body.ua.trim()) return body.ua.slice(0, UA_MAX);
  return header;
}

/** Only the host, never the full referring URL - the path someone came from can
 *  carry their search terms, and we have no use for those. */
function referrerHost(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  let host: string;
  try {
    host = new URL(raw).host.toLowerCase();
  } catch {
    return null;
  }
  if (!host || host.endsWith('eatthisdot.com') || host.startsWith('localhost')) return null;
  // Firestore map keys cannot contain dots.
  return host.replace(/\./g, '_').slice(0, 80);
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (isLocalAnalyticsHost(new URL(origin).hostname))
        return new NextResponse(null, { status: 204 });
    } catch {
      /* Ungültige Origins liefern keine zusätzliche Ausschlussinformation. */
    }
  }
  // A storage-free opt-out: both headers say "do not profile me", and honouring
  // them costs nothing. No cookie needed to remember the choice - the browser
  // re-sends it on every request.
  const gpc = request.headers.get('sec-gpc');
  const dnt = request.headers.get('dnt');
  if (gpc === '1' || dnt === '1') return new NextResponse(null, { status: 204 });
  // Der eigene Browser des Betreibers, per Knopf in /admin/stats abgemeldet —
  // dieselbe Wirkung wie GPC, nur ohne Browser-Erweiterung.
  if (hasNoCountCookie(request.headers.get('cookie'))) {
    return new NextResponse(null, { status: 204 });
  }

  const ip = clientIpFromXff(
    request.headers.get('x-forwarded-for'),
    request.headers.get('x-real-ip')
  );
  if (!ip) return new NextResponse(null, { status: 204 });
  // Eigene Anschlüsse und bekannte Suchcrawler zählen weder als Besucher
  // noch in Heatmaps: vor Ratenlimit und sämtlichen Schreibzugriffen abbrechen.
  if (isExcludedAnalyticsIp(ip) || isKnownCrawlerIp(ip))
    return new NextResponse(null, { status: 204 });

  const raw = await readBody(request, MAX_BODY);
  if (raw === null) return new NextResponse(null, { status: 413 });
  let body: Body;
  try {
    body = JSON.parse(raw) as Body;
  } catch {
    return new NextResponse(null, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return new NextResponse(null, { status: 400 });
  }

  if (isLocalAnalyticsUrl(body.referrer)) return new NextResponse(null, { status: 204 });

  const userAgent = userAgentOf(body, request.headers.get('user-agent'));
  if (isAutomated(userAgent)) return new NextResponse(null, { status: 204 });

  const path = pathKey(body.path);
  if (!path) return new NextResponse(null, { status: 204 });
  const event = typeof body.event === 'string' && EVENTS.has(body.event) ? body.event : null;
  // Ein unbekanntes Ereignis ist kein Seitenaufruf. Nur ohne Ereignisfeld
  // darf der Beacon den Besucher- und Seitenzähler erreichen.
  if ('event' in body && !event) return new NextResponse(null, { status: 204 });

  // `next dev` schreibt in die Produktions-Firestore (.env.local); ohne diese
  // Sperre zaehlten die eigenen Klicks als echter Traffic. Staging laeuft als
  // Produktions-Build und zaehlt.
  if (process.env.NODE_ENV !== 'production') return new NextResponse(null, { status: 204 });

  const day = berlinDay();
  const hash = visitorHash(ip, userAgent ?? '', day, countSalt());

  // Zwei Riegel, und die Reihenfolge ist die Aussagekraft: der an der Adresse
  // ist der einzige, den der Aufrufer nicht selbst verstellen kann.
  //
  // Fehlerpolitik `allow`: ein Beacon ist kein Grund, aus einer
  // Firestore-Stoerung einen Vorfall zu machen. Die Schreibvorgaenge unten
  // fangen ihr eigenes Scheitern ab — der Aufrufer bekommt in jedem Fall 204.
  const ipLimit = await checkWindowedRateLimit(
    `an-ip:${visitorHash(ip, '', day, countSalt())}`,
    IP_RATE_LIMITS,
    'allow'
  );
  if (!ipLimit.allowed) return new NextResponse(null, { status: 429 });
  const limit = await checkWindowedRateLimit(`an:${hash}`, RATE_LIMITS, 'allow');
  if (!limit.allowed) return new NextResponse(null, { status: 429 });

  const db = getAdminFirestore();

  if ('insight' in body) {
    const insight = parseInsight(body);
    if (!insight) return new NextResponse(null, { status: 204 });
    try {
      await writeInsight(db, day, insight);
    } catch (error) {
      console.error(
        '[count] insight write failed',
        error instanceof Error ? error.name : 'UnknownError'
      );
    }
    await markActive(db.collection('analytics_seen').doc(hash));
    return new NextResponse(null, { status: 204 });
  }

  // Ladezeiten: nur die Stufe je Kennzahl, Seitentyp und Gerät, kein Pfad
  // und kein Prüfwert (lib/analytics/webVitals.ts). Kein Zeichen von
  // Aktivität: der Browser schickt CLS und INP erst beim Verlassen der Seite.
  if ('vital' in body) {
    const vital = parseVital(body);
    if (!vital) return new NextResponse(null, { status: 204 });
    try {
      await db
        .collection('analytics_vitals')
        .doc(day)
        .set(
          {
            day,
            hist: {
              [vital.metric]: {
                [vital.page]: {
                  [vital.device]: { [String(vital.bucket)]: FieldValue.increment(1) },
                },
              },
            },
          },
          { merge: true }
        );
    } catch (error) {
      console.error(
        '[count] vitals write failed',
        error instanceof Error ? error.name : 'UnknownError'
      );
    }
    return new NextResponse(null, { status: 204 });
  }

  // Scrolltiefe und Klicks der Startseite: ein eigenes Dokument, kein
  // Seitenaufruf. Steht vor dem Seitenaufruf-Zweig, sonst zaehlte jeder Klick
  // als Aufruf.
  const home = HOME_PATHS.has(path) && !event ? parseHomeBeacon(body) : null;
  if (home) {
    const homeRef = db.collection('analytics_home').doc(day);
    try {
      await homeRef.set(await homeUpdate(home, day, homeRef), { merge: true });
    } catch (error) {
      console.error(
        '[count] home document write failed',
        error instanceof Error ? error.name : 'UnknownError'
      );
    }
    await markActive(db.collection('analytics_seen').doc(hash));
    return new NextResponse(null, { status: 204 });
  }
  if (typeof body.home === 'string') return new NextResponse(null, { status: 204 });

  const dayRef = db.collection('analytics_daily').doc(day);
  const inc = FieldValue.increment(1);
  const update: Record<string, unknown> = { day };
  const seen = db.collection('analytics_seen').doc(hash);
  let active: Promise<void> | null = null;

  if (event) {
    update.events = { [event]: inc };
    active = markActive(seen);
  } else {
    // Die Schluessel, die heute schon im Dokument stehen — hoechstens einmal je
    // Minute und Instanz gelesen. Ohne diese Sicht kann der Zaehler nicht
    // wissen, ob ein Pfad neu ist, und damit auch nicht, wann Schluss ist.
    // Nur dieser Zweig braucht sie: `events` steht auf einer Allowlist und
    // kennt keine freien Schluessel.
    const known = await dayKeys(day, async () => (await dayRef.get()).data());
    const budgeted = (map: 'paths' | 'entryPaths' | 'continuations', key: string) =>
      keyWithinBudget(known, map, key, OVERFLOW_PATH);

    update.pageviews = inc;
    update.paths = { [budgeted('paths', path)]: inc };
    // Die Seite, von der dieser Aufruf kam. Daraus ergibt sich die
    // Ausstiegsseite rein rechnerisch — Ausstiege(P) = paths[P] -
    // continuations[P] — ohne dass je ein Aufruf mit einer Person verknuepft
    // wird. Siehe previousInternalPath() in lib/analytics.ts; dort steht auch,
    // warum es keine Sitzungskennung ist.
    //
    // Genauigkeit: ein harter Reload behaelt den urspruenglichen Referrer, gilt
    // also NICHT als Fortsetzung, und bfcache liefert nicht immer einen
    // frischen. Ausstiege werden dadurch eher ueberschaetzt. Fuer "welche Seite
    // verliert Leute" reicht das; als absolute Zahl nicht zitieren.
    const from = pathKey(body.from);
    if (from) update.continuations = { [budgeted('continuations', from)]: inc };

    const host = referrerHost(body.referrer);
    if (host) {
      update.referrers = { [keyWithinBudget(known, 'referrers', host, OVERFLOW_HOST)]: inc };
    }

    // Prüfsumme und erster Tagesaufruf werden gemeinsam bestätigt. Scheitert
    // der Tageszähler, darf keine verbrauchte Besucherkennung zurückbleiben.
    const now = Date.now();
    // Die Probe darf das echte Einstiegsbudget nicht reservieren: bei einem
    // Wiederholungsaufruf scheitert create, und es gibt keinen neuen Einstieg.
    const entryKeys = known ? { ...known, entryPaths: new Set(known.entryPaths) } : null;
    const entryPath = keyWithinBudget(entryKeys, 'entryPaths', path, OVERFLOW_PATH);
    const first = db.batch();
    first.create(seen, {
      expiresAt: Timestamp.fromMillis(now + SEEN_TTL_MS),
      lastSeenAt: Timestamp.fromMillis(now),
    });
    first.set(
      dayRef,
      {
        ...update,
        visitors: inc,
        entryPaths: { [entryPath]: inc },
        entryChannels: { [channelOf(body.referrer, body.channelHint)]: inc },
      },
      { merge: true }
    );
    try {
      await first.commit();
      if (entryPath === path) known?.entryPaths.add(path);
    } catch (error) {
      // Nur ALREADY_EXISTS belegt einen Wiederholungsaufruf. Eine Störung
      // darf niemals als „Besucher schon gezählt“ interpretiert werden.
      if ((error as { code?: number }).code === 6) {
        const repeat = db.batch();
        repeat.update(seen, { lastSeenAt: Timestamp.fromMillis(now) });
        repeat.set(dayRef, update, { merge: true });
        try {
          await repeat.commit();
        } catch (cause) {
          console.error(
            '[count] repeat view write failed',
            cause instanceof Error ? cause.name : 'UnknownError'
          );
        }
      } else {
        console.error(
          '[count] first view write failed',
          error instanceof Error ? error.name : 'UnknownError'
        );
      }
    }
    return new NextResponse(null, { status: 204 });
  }

  // Ein Beacon darf nicht 500 antworten: jede Firestore-Stoerung wuerde sonst
  // ein Sentry-Vorfall, fuer einen Aufruf, den niemand wiederholt.
  try {
    await dayRef.set(update, { merge: true });
  } catch (error) {
    console.error(
      '[count] day document write failed',
      error instanceof Error ? error.name : 'UnknownError'
    );
  }
  await active;
  return new NextResponse(null, { status: 204 });
}

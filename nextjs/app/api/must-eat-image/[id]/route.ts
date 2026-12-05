import { NextRequest, NextResponse } from 'next/server';

import { clientIpFromXff } from '@/lib/clientIp';
import { berlinDay, countSalt, visitorHash } from '@/lib/analytics/visitorHash';
import { getPublicMustEatIds, getPublishedMustEatContentKey } from '@/lib/map/server-initial-map-data';
import { getCollectedArchivedMustEatContentKey } from '@/lib/must-eat/archive.server';
import { renderPrivateMustEatImage, type ImageVariant } from '@/lib/must-eat/private-image';
import {
  PREMIUM_ACCESS_TTL_SECONDS,
  premiumAccessCookieName,
  readPremiumAccessToken,
} from '@/lib/must-eat/premium-access';
import { premiumSessionCookieName, readPremiumSessionUid } from '@/lib/must-eat/premium-session';
import { coalesceRateLimit } from '@/lib/rateLimitCoalesce';
import { checkWindowedRateLimitBatch } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/;

// Zwei Bilder, zwei Regeln. Ein aufgedecktes Must-Eat geht ohnehin an jeden
// anonymen Besucher — daran ist nichts zu schützen, und ohne Cache holte jeder
// Startseiten-Aufruf sechs Originale aus dem Bucket und rechnete sharp neu.
// Preis, bewusst abgenommen: eine wieder verdeckte Karte kommt bis zu max-age
// noch aus Caches, Zurücknehmen wirkt also nicht sofort.
const PUBLIC_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=3600';
// Verdeckt: nur der eigene Browser, und der genau so lange, wie die Capability
// gilt, die das Bild freigab, nie ein geteilter Cache. Kein `no-store`: Sonst
// holte jedes Zurückblättern auf dieselbe Karte sie neu. Fehlerantworten
// bleiben ohne Cache.
const COVERED_CACHE_CONTROL = `private, max-age=${PREMIUM_ACCESS_TTL_SECONDS}`;
const NO_STORE = 'private, no-store';

// Aufrufer hängen über `sanityImageLoader` ein `?w=…&auto=format&q=…` an, und
// die Route skaliert selbst.
//
// Die Breite rastet auf eine feste Leiter ein: ein beliebiges `?w=` wäre ein
// CPU-Verstärker, jede neue Zahl ein sharp-Lauf und ein Eintrag im
// Prozess-Cache (lib/must-eat/private-image). 440 ist die 2x-Sprosse des
// Startseiten-Teasers, 540 die 3x-Sprosse der 170–180-px-Rasterkarten; ohne sie
// fielen beide auf 720. Neue Sprossen nur mit Vorsatz.
const ALLOWED_WIDTHS = [90, 180, 360, 440, 540, 720, 1200] as const;

function pickWidth(raw: string | null): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return ALLOWED_WIDTHS.find((w) => w >= n) ?? null;
}

// Dieselbe Begründung wie bei der Breitenleiter: Ein freies `q` zwischen 40 und
// 90 wären 51 Stufen, jede ein eigener sharp-Lauf und, weil `q` in
// Cache-Variante und ETag steht, eine eigene Cache-Zeile, jede mit
// Bucket-Download davor. Also zwei Sprossen: die Vorgabe und eine sparsame
// darunter. Neue nur mit demselben Vorsatz wie eine neue Breite.
const ALLOWED_QUALITIES = [60, 80] as const;
const DEFAULT_QUALITY = 80;

function pickQuality(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_QUALITY;
  return ALLOWED_QUALITIES.find((q) => q >= n) ?? DEFAULT_QUALITY;
}

// Der Server-Riegel vor bezahlten Bytes: ein Treffer kostet einen GCS-Download
// plus einen sharp-Lauf. Großzügig, weil eine Startseite sechs Karten auf
// einmal holt und hinter einer NAT mehrere Leute sitzen.
//
// Er steht nur vor dieser Arbeit, nicht vor jeder Anfrage: was aus dem
// Prozess-Cache kommt, hat den Bucket nie berührt, und der Verweigerungs-Zweig
// (403) kostet nichts.
const IMAGE_RATE_LIMITS = { perMinute: 240, perDay: 6000 };

// Gleichzeitige Anfragen derselben IP teilen sich eine Transaktion — der Rest
// der Riegel-Geschichte steht in lib/rateLimitCoalesce.ts.
const limitImageWork = coalesceRateLimit((key, count) =>
  checkWindowedRateLimitBatch(key, IMAGE_RATE_LIMITS, 'deny', count)
);

class ImageRateLimited extends Error {
  constructor(readonly reason: string | undefined) {
    super('rate limited');
    this.name = 'ImageRateLimited';
  }
}

async function refuseWhenRateLimited(request: NextRequest): Promise<void> {
  const ip = clientIpFromXff(
    request.headers.get('x-forwarded-for'),
    request.headers.get('x-real-ip')
  );
  if (!ip) return;
  // `deny`, wenn Firestore nicht antwortet — dieselbe Abwaegung wie
  // `checkRateLimitFailClosed` in lib/rateLimit.ts: kostet die Aktion Geld,
  // ist kein Riegel ein Grund weiterzumachen.
  const key = visitorHash(ip, '', berlinDay(), countSalt());
  const limit = await limitImageWork(`img:${key}`);
  if (!limit.allowed) throw new ImageRateLimited(limit.reason);
}

function forbidden(): NextResponse {
  const response = NextResponse.json({ error: 'forbidden' }, { status: 403 });
  response.headers.set('Cache-Control', NO_STORE);
  return response;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!SAFE_ID.test(id)) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  // Öffentlich zuerst, Cookie danach — und diese Reihenfolge ist nicht kosmetisch.
  // Die beiden Zweige antworten mit unterschiedlichem Cache-Control, also darf die
  // Entscheidung nur am Bild hängen und nie am Aufrufer: sonst läge dieselbe URL
  // mal als `public`, mal als `no-store` vor, und eine Karte, die beides ist,
  // fiele in den no-store-Zweig.
  const publicIds = await getPublicMustEatIds();
  const isPublic = publicIds.has(id);

  // Nur eine verdeckte Karte braucht die Session-Runde: `verifySessionCookie`
  // geht an Firebase Admin, und ein aufgedecktes Bild ist ohne Cookie erlaubt.
  let allowed = isPublic;
  let sessionUid: string | null = null;
  if (!allowed) {
    const capability = request.cookies.get(premiumAccessCookieName())?.value;
    sessionUid = await readPremiumSessionUid(
      request.cookies.get(premiumSessionCookieName())?.value
    );
    const cookieAccess = sessionUid
      ? readPremiumAccessToken(capability, sessionUid)
      : process.env.NODE_ENV !== 'production'
        ? readPremiumAccessToken(capability, 'development')
        : null;
    allowed = cookieAccess?.has(id) ?? false;
  }
  if (!allowed && !sessionUid) return forbidden();

  const query = request.nextUrl.searchParams;
  const width = pickWidth(query.get('w'));
  const variant: ImageVariant | null = width
    ? { width, quality: pickQuality(query.get('q')), webp: query.get('auto') === 'format' }
    : null;

  try {
    const activeKey = allowed ? await getPublishedMustEatContentKey(id) : null;
    // Eine Archivkarte braucht einen bisherigen Besitznachweis, auch bei einem noch gültigen Bildschlüssel.
    const contentKey =
      activeKey ?? (sessionUid ? await getCollectedArchivedMustEatContentKey(sessionUid, id) : null);
    if (!contentKey) return forbidden();
    const image = await renderPrivateMustEatImage(contentKey, variant, () =>
      refuseWhenRateLimited(request)
    );
    return new NextResponse(new Uint8Array(image.body), {
      headers: {
        'Cache-Control': isPublic && activeKey ? PUBLIC_CACHE_CONTROL : COVERED_CACHE_CONTROL,
        'Content-Type': image.contentType,
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        ...(image.etag ? { ETag: image.etag } : {}),
      },
    });
  } catch (error) {
    if (error instanceof ImageRateLimited) {
      const response = NextResponse.json(
        { error: 'rate_limited', reason: error.reason },
        { status: 429 }
      );
      response.headers.set('Cache-Control', NO_STORE);
      return response;
    }
    console.error(
      '[must-eat-image] private asset unavailable',
      error instanceof Error ? error.name : 'UnknownError'
    );
    const response = NextResponse.json({ error: 'asset unavailable' }, { status: 503 });
    response.headers.set('Cache-Control', NO_STORE);
    return response;
  }
}

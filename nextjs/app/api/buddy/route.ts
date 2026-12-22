import { readBody } from '@/lib/http/readBody';
import { createHash } from 'node:crypto';
import * as Sentry from '@sentry/nextjs';
import { NextResponse } from 'next/server';
import { allowBurst, checkWindowedRateLimit } from '@/lib/rateLimit';
import {
  sessionLimitsFromEnv,
  ipLimitsFromEnv,
  globalLimitsFromEnv,
} from '@/lib/buddy/rateLimits';
import { createAnthropicLlmClient, runBuddyTurn, type OwnedPacks } from '@/lib/buddy/orchestrator';
import { getPublicDishes } from '@/lib/buddy/publicDishes.server';
import { isOutOfCredit } from '@/lib/buddy/outOfCredit';
import { getAdminFirestore } from '@/lib/firebase/admin';
import { verifyBearer } from '@/lib/firebase/bearerAuth';
import { resolveEntitlements } from '@/lib/firebase/entitlements';
import {
  searchSpots,
  searchArticles,
  spotsBySlugs,
  SAVED_SPOTS_LIMIT,
} from '@/lib/buddy/retrieval';
import { clientIpFromXff } from '@/lib/clientIp';
import { encodeBuddyEvent } from '@/lib/buddy/stream';
import type { LatLng } from '@/lib/buddy/geo';
import type { ChatMessage, Locale } from '@/lib/buddy/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_MESSAGES = 20;
const MAX_CONTENT = 2000;

function parseBody(body: unknown):
  | {
      ok: true;
      sessionId: string;
      messages: ChatMessage[];
      locale: Locale;
      geo?: { lat: number; lng: number };
    }
  | { ok: false } {
  if (typeof body !== 'object' || body === null) return { ok: false };
  const b = body as Record<string, unknown>;
  const sessionId = typeof b.sessionId === 'string' ? b.sessionId.trim() : '';
  if (!sessionId) return { ok: false };
  if (sessionId.length > 128 || sessionId.includes('/') || sessionId === '.' || sessionId === '..')
    return { ok: false };
  if (!Array.isArray(b.messages) || b.messages.length === 0) return { ok: false };
  const messages: ChatMessage[] = [];
  for (const m of b.messages.slice(-MAX_MESSAGES)) {
    if (typeof m !== 'object' || m === null) return { ok: false };
    const msg = m as Record<string, unknown>;
    const role = msg.role;
    const content = msg.content;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string')
      return { ok: false };
    messages.push({ role, content: content.slice(0, MAX_CONTENT) });
  }
  if (messages.at(-1)?.role !== 'user' || !messages.at(-1)?.content.trim()) return { ok: false };
  const locale: Locale = b.locale === 'en' ? 'en' : 'de';
  let geo: { lat: number; lng: number } | undefined;
  if (typeof b.geo === 'object' && b.geo !== null) {
    const g = b.geo as Record<string, unknown>;
    if (
      typeof g.lat === 'number' &&
      typeof g.lng === 'number' &&
      g.lat >= -90 &&
      g.lat <= 90 &&
      g.lng >= -180 &&
      g.lng <= 180
    ) {
      geo = { lat: g.lat, lng: g.lng };
    }
  }
  return { ok: true, sessionId, messages, locale, geo };
}

// Wer fragt: die uid für die Merkliste und, was das Konto schon besitzt, damit
// Remy es nicht anbietet. Dieselbe Ableitung wie /api/map-data: verifiziertes
// Token → resolveEntitlements, und nur dort ist der Admin-Zugang sichtbar. Ohne
// Token oder mit ungültigem Token fragt ein Gast — jedes Pack darf, es gibt
// keine Merkliste, und der Chat bleibt in jedem Fall erreichbar.
async function resolveViewer(
  request: Request
): Promise<{ uid: string; owned: OwnedPacks } | undefined> {
  const auth = await verifyBearer(request);
  if (auth.status === 'missing') return undefined;
  try {
    if (auth.status === 'invalid') throw auth.error;
    const ent = await resolveEntitlements(auth.uid, auth.identity);
    return {
      uid: auth.uid,
      owned: { fullCatalog: ent.isAdmin || ent.hasAllBerlin, categorySlugs: ent.categorySlugs },
    };
  } catch (error) {
    Sentry.captureException(error, { tags: { source: 'buddy-viewer' } });
    return undefined;
  }
}

/**
 * Die geherzten Spots eines Kontos. `users/{uid}/favorites` ist
 * die Quelle (dieselbe wie die Karte), gelesen mit dem Admin-SDK; die uid
 * stammt aus dem verifizierten Token, nie aus dem Body.
 *
 * Einträge ohne `slug` fallen still raus. Bei Lesefehlern in Firestore oder
 * Sanity signalisiert null, dass der Inhalt der Merkliste unbekannt ist.
 */
async function savedSpots(uid: string, locale: Locale, geo?: LatLng) {
  try {
    const snap = await getAdminFirestore()
      .collection('users')
      .doc(uid)
      .collection('favorites')
      .limit(SAVED_SPOTS_LIMIT)
      .get();
    const slugs = snap.docs
      .map((d) => d.get('slug'))
      .filter((slug): slug is string => typeof slug === 'string' && slug.length > 0);
    return await spotsBySlugs(slugs, locale, geo);
  } catch (error) {
    Sentry.captureException(error, { tags: { source: 'buddy-saved-spots' } });
    return null;
  }
}

// Hashed before use so no raw IP is ever stored (rate-limit bucketing only).
// IP-hop selection (which x-forwarded-for hop is the real client) lives in
// lib/clientIp — route files can't carry extra exports.
function clientIpHash(request: Request): string | null {
  const ip = clientIpFromXff(
    request.headers.get('x-forwarded-for'),
    request.headers.get('x-real-ip')
  );
  if (!ip && process.env.NODE_ENV !== 'production') return null;
  const salt = process.env.BUDDY_IP_SALT;
  if (!salt) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('BUDDY_IP_SALT is required in production');
    }
    return createHash('sha256').update(`${ip}:eat-this-buddy-dev`).digest('hex').slice(0, 40);
  }
  return createHash('sha256')
    .update((ip ?? 'unknown') + salt)
    .digest('hex')
    .slice(0, 40);
}

export async function POST(request: Request) {
  const ipHash = clientIpHash(request);
  if (ipHash && !allowBurst('buddy:' + ipHash, Math.max(10, ipLimitsFromEnv().perMinute * 2))) {
    return NextResponse.json({ error: 'rate_limited', reason: 'per_minute' }, { status: 429 });
  }
  let raw: unknown;
  try {
    const body = await readBody(request, 128 * 1024);
    if (body === null) return new Response(null, { status: 413 });
    raw = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const parsed = parseBody(raw);
  if (!parsed.ok) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });

  // IP limit first (the real abuse guard — sessionId is client-controlled),
  // then the per-session limit. Either tripping returns 429 before any LLM work.
  if (ipHash) {
    // `deny`: jede durchgelassene Anfrage kostet Anthropic-Tokens.
    const ipLimit = await checkWindowedRateLimit(`buddy:ip:${ipHash}`, ipLimitsFromEnv(), 'deny');
    if (!ipLimit.allowed) {
      return NextResponse.json({ error: 'rate_limited', reason: ipLimit.reason }, { status: 429 });
    }
  }
  const limit = await checkWindowedRateLimit(
    `buddy:s:${parsed.sessionId}`,
    sessionLimitsFromEnv(),
    'deny'
  );
  if (!limit.allowed) {
    return NextResponse.json({ error: 'rate_limited', reason: limit.reason }, { status: 429 });
  }
  // Der gemeinsame Tagestopf zuletzt: wer schon an seiner eigenen Grenze
  // scheitert, verbraucht nichts davon. Eigener Grund, damit der Chat „für
  // heute ausgebucht" sagen kann statt „frag gleich nochmal".
  const shared = await checkWindowedRateLimit('buddy:global', globalLimitsFromEnv(), 'deny');
  if (!shared.allowed) {
    const reason = shared.reason === 'per_day' ? 'global' : shared.reason;
    return NextResponse.json({ error: 'rate_limited', reason }, { status: 429 });
  }

  const viewer = await resolveViewer(request);
  const owned = viewer?.owned;
  /* Nur für angemeldete Konten: ohne Konto gibt es keine Merkliste, und ein
     Werkzeug, das immer leer antwortet, lädt nur zu Fragen ein, die niemand
     beantworten kann. Die Slugs werden erst geholt, wenn Remy das Werkzeug
     tatsächlich ruft — die meisten Fragen brauchen es nie. */
  const listSavedSpots = viewer
    ? (locale: Locale) => savedSpots(viewer.uid, locale, parsed.geo)
    : undefined;
  const llm = createAnthropicLlmClient();
  const encoder = new TextEncoder();
  const abortController = new AbortController();
  const abort = () => abortController.abort();
  request.signal.addEventListener('abort', abort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of runBuddyTurn(
          { messages: parsed.messages, locale: parsed.locale, geo: parsed.geo, owned },
          { llm, searchSpots, searchArticles, listSavedSpots, getPublicDishes },
          { signal: abortController.signal }
        )) {
          if (abortController.signal.aborted) return;
          controller.enqueue(encoder.encode(encodeBuddyEvent(event)));
        }
      } catch (error: unknown) {
        if (!abortController.signal.aborted) {
          const outOfCredit = isOutOfCredit(error);
          const eventId = Sentry.captureException(error, {
            tags: { source: 'buddy-stream' },
            extra: {
              locale: parsed.locale,
              messageCount: parsed.messages.length,
              hasGeo: parsed.geo !== undefined,
            },
          });
          // Keep Cloud Logging useful without copying the provider error,
          // prompt, session ID, IP, geo coordinates, or retrieved content.
          console.error('Buddy stream failed', {
            source: 'buddy-stream',
            locale: parsed.locale,
            messageCount: parsed.messages.length,
            hasGeo: parsed.geo !== undefined,
            // Nur der Befund, nicht der Anbietertext: macht den leeren
            // Guthaben-Topf in Cloud Logging auf einen Blick sichtbar.
            ...(outOfCredit ? { reason: 'out_of_credit' } : {}),
            sentryEventId: eventId,
          });
          controller.enqueue(
            encoder.encode(
              encodeBuddyEvent({
                type: 'error',
                value: outOfCredit ? 'buddy_out_of_credit' : 'buddy_failed',
              })
            )
          );
        }
      } finally {
        request.signal.removeEventListener('abort', abort);
        if (!abortController.signal.aborted) controller.close();
      }
    },
    cancel() {
      abortController.abort();
      request.signal.removeEventListener('abort', abort);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'private, no-store',
    },
  });
}

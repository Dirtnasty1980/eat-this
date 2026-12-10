import { readBody } from '@/lib/http/readBody';
import { NextResponse } from 'next/server';
import { allowBurst, checkRateLimit, clientIp } from '@/lib/rateLimit';
import { rateLimitKey } from '@/lib/rateLimitKey';
import { sendMagicLinkEmail } from '@/lib/auth/sendMagicLink';
import { isStaging } from '@/lib/env';
import { REFERRER_COOKIE, UID_SHAPE } from '@/lib/referral/constants';
import { mailLocale } from '@/emails/locale';

export const runtime = 'nodejs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Only ever hand Firebase a continue URL that points back at our own app.
// `continueUrl` arrives from the client (and the Stripe webhook) — an
// unvalidated value would let this endpoint mint sign-in links that bounce
// the user off to an arbitrary destination after authenticating.
function sanitizeContinueUrl(raw: string | undefined, origin: string, fallback: string): string {
  if (!raw) return fallback;
  let candidate: URL;
  try {
    candidate = new URL(raw, origin);
  } catch {
    return fallback;
  }
  const allowedOrigins = new Set(
    [
      origin,
      process.env.NEXT_PUBLIC_APP_URL,
      ...(isStaging ? [] : ['https://www.eatthisdot.com']),
    ].filter(Boolean) as string[]
  );
  if (allowedOrigins.has(candidate.origin)) return candidate.toString();
  // A local dev server may run on any port; a deployed app never returns there.
  if (
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/localhost(:\d+)?$/.test(candidate.origin)
  ) {
    return candidate.toString();
  }
  return fallback;
}

/** Ein einzelner Cookie aus dem rohen Header. Kein NextRequest hier: die
 *  Route nimmt ein blankes `Request` entgegen, und das soll sie auch. */
function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Den Einladenden mit in die Continue-URL legen.
 *
 * Der `pending_referrer`-Cookie liegt in dem Browser, der den Einladungslink
 * angeklickt hat. Die Anmeldung schliesst aber oft in einem anderen ab (die
 * Gmail-App reicht den Link an ihren eigenen Webview weiter); dort gibt es
 * keinen Cookie, und /api/referral/confirm faende keinen Einladenden.
 *
 * Die Continue-URL ist der einzige Traeger, der den Posteingang ueberlebt. Die
 * Mailadresse wird aus Sicherheitsgründen nicht im Link transportiert.
 *
 * Der Parameter ist `ref`, derselbe, den die Einladung selbst benutzt: beim
 * Landen greift die Middleware erneut und setzt den Cookie im richtigen
 * Browser.
 *
 * Ein vom Client mitgeschickter `ref` wird verworfen, nicht ergaenzt: die
 * Quelle ist hier der Cookie, nicht der Request-Body.
 */
function withReferrer(continueUrl: string, cookieHeader: string | null): string {
  let url: URL;
  try {
    url = new URL(continueUrl);
  } catch {
    return continueUrl;
  }
  url.searchParams.delete('ref');
  const referrer = readCookie(cookieHeader, REFERRER_COOKIE);
  if (referrer && UID_SHAPE.test(referrer)) url.searchParams.set('ref', referrer);
  return url.toString();
}

export async function POST(request: Request) {
  const ip = clientIp(request);
  const ipKey = rateLimitKey('magic-link:ip', ip);
  if (!allowBurst(ipKey, 15)) {
    return NextResponse.json({ error: 'rate-limited' }, { status: 429 });
  }
  let payload: unknown;
  try {
    const body = await readBody(request, 8 * 1024);
    if (body === null) return new Response(null, { status: 413 });
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return NextResponse.json({ error: 'invalid-email' }, { status: 400 });
  }
  const body = payload as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'invalid-email' }, { status: 400 });
  }

  // The public endpoint sends real email. Limit both address and IP;
  // store only hashed identifiers in the rate-limit collection.
  // Reject a throttled source before touching any new address bucket.
  if (
    !(await checkRateLimit(ipKey, 10, 60 * 60 * 1000)) ||
    !(await checkRateLimit(rateLimitKey('magic-link:email', email), 3, 60 * 60 * 1000)) ||
    !(await checkRateLimit('magic-link:global', 60, 60_000))
  ) {
    return NextResponse.json({ error: 'rate-limited' }, { status: 429 });
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.NODE_ENV !== 'production' && request.headers.get('origin')) ||
    'https://www.eatthisdot.com';

  const locale = mailLocale(body.locale);

  // Die Continue-URL ist die Seite, auf der der Link aus der Mail landet und
  // die Anmeldung bestaetigt wird (EmailLinkSignIn), plus `ref` fuer den
  // Einladenden. Ohne eigene Continue-URL landet EN auf /en: `/` ist immer
  // Deutsch.
  const continueUrl = withReferrer(
    sanitizeContinueUrl(
      typeof body.continueUrl === 'string' ? body.continueUrl : undefined,
      origin,
      locale === 'en' ? `${origin}/en` : `${origin}/`
    ),
    request.headers.get('cookie')
  );

  // Static /pics/email assets are intentionally outside the staging Basic
  // Auth matcher. Keep staging mail on its own host; never fall back to the
  // production site from a staging request.
  const emailAssetBase = process.env.EMAIL_ASSET_BASE_URL || origin;

  const result = await sendMagicLinkEmail({
    email,
    continueUrl,
    appUrl: emailAssetBase,
    locale,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

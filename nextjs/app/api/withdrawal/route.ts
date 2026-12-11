import { createHash } from 'node:crypto';
import * as Sentry from '@sentry/nextjs';
import { Resend } from 'resend';
import { readBody } from '@/lib/http/readBody';
import { getAdminFirestore } from '@/lib/firebase/admin';
import { getPack } from '@/lib/stripe-catalog';
import { checkRateLimitFailClosed, clientIp } from '@/lib/rateLimit';
import { rateLimitKey } from '@/lib/rateLimitKey';

const unavailable = () => Response.json({ error: 'unavailable' }, { status: 503 });
const invalid = () => Response.json({ error: 'invalid' }, { status: 400 });

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 });
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return invalid();
  const raw = await readBody(req, 4096);
  if (raw === null) return new Response(null, { status: 413 });
  let data;
  try { data = JSON.parse(raw); } catch { return invalid(); }
  if (data?.confirmed !== true || typeof data.name !== 'string' || typeof data.email !== 'string'
    || typeof data.packId !== 'string' || typeof data.date !== 'string'
    || typeof data.requestId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(data.requestId)) return invalid();

  const name = data.name.trim().normalize();
  const email = data.email.trim();
  const date = data.date;
  const pack = getPack(data.packId);
  if (!pack || !name || name.length > 120 || !/^[\p{L}\p{M} .’'ʼ-]+$/u.test(name)
    || /(?:www\.|[\p{L}]\.[\p{L}]{2,})/iu.test(name)
    || email.length > 254 || !/^[^\s@,;<>:"\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)
    || (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
      || new Date(date).toISOString().slice(0, 10) !== date))) return invalid();

  const limits = await Promise.all([
    checkRateLimitFailClosed(rateLimitKey('withdrawal:ip', clientIp(req)), 12, 3600000),
    checkRateLimitFailClosed(rateLimitKey('withdrawal:address', email.toLowerCase()), 6, 3600000),
  ]);
  if (limits.includes(false)) return new Response(null, { status: 429 });

  // Never look up the address or revoke a purchase here. Matching is a separate
  // support action. A retry of the same declaration retains its original time.
  const de = data.locale !== 'en';
  const fields = { name, email, date, packId: pack.packId, locale: de ? 'de' : 'en' };
  const id = createHash('sha256').update(JSON.stringify([data.requestId, fields])).digest('hex');
  const reference = id.slice(0, 16).toUpperCase();
  const db = getAdminFirestore();
  const doc = db.collection('_withdrawals').doc(id);
  let receipt;
  try {
    receipt = await db.runTransaction(async (tx) => {
      const previous = await tx.get(doc);
      if (previous.exists) return {
        received: String(previous.get('received')), mailed: previous.get('mailed') === true,
      };
      const received = new Date().toISOString();
      tx.create(doc, { ...fields, reference, received, mailed: false, state: 'open' });
      return { received, mailed: false };
    });
  } catch {
    Sentry.captureMessage('Withdrawal storage unavailable', 'error');
    return unavailable();
  }

  const { received } = receipt;
  let mailed = receipt.mailed;
  if (!mailed) {
    const text = [
      de ? 'Eingang deines Widerrufs bei Eat This' : 'Eat This withdrawal received',
      reference, received, name, email,
      de ? 'Hiermit widerrufe ich den Vertrag über den Kauf dieses Packs.' : 'I hereby withdraw from the contract for this pack.',
      pack.displayName, date,
      de ? 'Wir bestätigen den Eingang. Die Prüfung steht noch aus.' : 'This confirms receipt. Review is pending.',
    ].filter(Boolean).join('\n');
    try {
      const key = process.env.RESEND_API_KEY;
      const from = process.env.RESEND_FROM_EMAIL;
      const live = process.env.NEXT_PUBLIC_ENV === 'production';
      const to = live ? email : process.env.STAGING_EMAIL_RECIPIENT;
      if (!key || !from || !to) throw new Error();
      const resend = new Resend(key);
      const result = await resend.emails.send({
        from: 'Eat This <' + from + '>', to,
        ...(live && email.toLowerCase() !== 'hello@eatthisdot.com' ? { bcc: 'hello@eatthisdot.com' } : {}),
        subject: (de ? 'Eingang deines Widerrufs · ' : 'Withdrawal received · ') + reference,
        text,
      }, { idempotencyKey: 'withdrawal/' + id });
      if (result.error || !result.data?.id) throw new Error();
      mailed = true;
      await doc.update({ mailed: true });
    } catch {
      Sentry.captureMessage('Withdrawal receipt needs review', { level: 'error', extra: { reference } });
    }
  }
  return Response.json({ received, reference, mailed }, { headers: { 'Cache-Control': 'no-store' } });
}

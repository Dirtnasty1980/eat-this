import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/withdrawal/route';

const f = vi.hoisted(() => ({
  send: vi.fn(), allow: vi.fn(), log: vi.fn(), rows: new Map<string, Record<string, unknown>>(),
}));
vi.mock('@sentry/nextjs', () => ({ captureMessage: f.log }));
vi.mock('resend', () => ({ Resend: class { emails = { send: f.send }; } }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimitFailClosed: f.allow, clientIp: () => '127.0.0.1' }));
vi.mock('@/lib/firebase/admin', () => ({
  getAdminFirestore: () => ({
    collection: () => ({ doc: (id: string) => ({ id, update: (v: object) => Object.assign(f.rows.get(id)!, v) }) }),
    runTransaction: (fn: (tx: object) => unknown) => fn({
      get: ({ id }: { id: string }) => ({ exists: f.rows.has(id), get: (key: string) => f.rows.get(id)?.[key] }),
      create: ({ id }: { id: string }, v: Record<string, unknown>) => f.rows.set(id, v),
    }),
  }),
}));

function request(overrides = {}) {
  return new Request('https://example.org/api/withdrawal', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      requestId: '418d9451-226c-442e-9747-db904ac14601', confirmed: true, locale: 'de',
      name: 'Zoë Meier', email: 'customer@example.org', packId: 'category-lunch', date: '', ...overrides,
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  f.rows.clear();
  f.allow.mockResolvedValue(true);
  f.send.mockResolvedValue({ data: { id: 'mock' } });
  vi.stubEnv('RESEND_API_KEY', 'mock');
  vi.stubEnv('RESEND_FROM_EMAIL', 'shop@example.org');
  vi.stubEnv('STAGING_EMAIL_RECIPIENT', 'sink@example.org');
  vi.stubEnv('NEXT_PUBLIC_ENV', 'staging');
});
afterEach(() => vi.unstubAllEnvs());
describe('withdrawal', () => {
  it('records once and sends only to the staging sink', async () => {
    const first = await (await POST(request())).json();
    expect(first.mailed).toBe(true);
    expect(await (await POST(request())).json()).toEqual(first);
    expect(f.rows.size).toBe(1);
    expect(f.send).toHaveBeenCalledTimes(1);
    const message = f.send.mock.calls[0][0];
    expect(message.to).toBe('sink@example.org');
    expect(message.bcc).toBeUndefined();
    expect(message.text).toContain(first.received);
    expect(message.text).toContain('Lunch');
  });
  it.each([{ name: 'https://example.org' }, { email: 'foo@example.org,b@example.org' },
    { packId: '__proto__' }, { confirmed: false }, { date: '2026-02-30' }])('refuses invalid fields', async (body) => {
    expect((await POST(request(body))).status).toBe(400);
    expect(f.rows.size).toBe(0);
    expect(f.send).not.toHaveBeenCalled();
  });
  it('retains receipt time when sending fails and retries the same request safely', async () => {
    f.send.mockRejectedValueOnce(new Error('offline'));
    const first = await (await POST(request())).json();
    expect(first.mailed).toBe(false);
    expect(f.log).toHaveBeenCalled();
    expect(await (await POST(request())).json()).toEqual({ ...first, mailed: true });
    expect(f.rows.size).toBe(1);
  });
  it('blocks excessive requests before storage', async () => {
    f.allow.mockResolvedValue(false);
    expect((await POST(request())).status).toBe(429);
    expect(f.rows.size).toBe(0);
  });
});

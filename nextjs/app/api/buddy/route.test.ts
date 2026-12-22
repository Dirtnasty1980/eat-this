import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  captureException: vi.fn(),
  runBuddyTurn: vi.fn(),
  spotsBySlugs: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException: mocks.captureException,
}));
vi.mock('@/lib/rateLimit', () => ({
  allowBurst: () => true,
  checkWindowedRateLimit: vi.fn(),
}));
vi.mock('@/lib/buddy/rateLimits', () => ({
  sessionLimitsFromEnv: () => ({ perMinute: 5, perDay: 10 }),
  ipLimitsFromEnv: () => ({ perMinute: 5, perDay: 10 }),
  globalLimitsFromEnv: () => ({ perMinute: 20, perDay: 50 }),
}));
vi.mock('@/lib/buddy/orchestrator', () => ({
  createAnthropicLlmClient: () => ({ runTurn: () => ({}) }),
  runBuddyTurn: mocks.runBuddyTurn,
}));
vi.mock('@/lib/buddy/retrieval', () => ({
  searchSpots: vi.fn(),
  searchArticles: vi.fn(),
  SAVED_SPOTS_LIMIT: 24,
  spotsBySlugs: mocks.spotsBySlugs,
}));
const account = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  resolveEntitlements: vi.fn(),
  getAdminFirestore: vi.fn(),
}));
vi.mock('@/lib/firebase/admin', () => ({
  getAdminFirestore: account.getAdminFirestore,
  getAdminAuth: () => ({ verifyIdToken: account.verifyIdToken }),
}));
vi.mock('@/lib/firebase/entitlements', () => ({
  resolveEntitlements: account.resolveEntitlements,
}));

import { POST } from './route';
import { clientIpFromXff } from '@/lib/clientIp';
import { checkWindowedRateLimit } from '@/lib/rateLimit';

function req(body: unknown): Request {
  return new Request('http://localhost/api/buddy', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/buddy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.captureException.mockReturnValue('sentry-event-id');
    mocks.runBuddyTurn.mockImplementation(async function* () {
      yield { type: 'text', value: 'hi' };
      yield { type: 'done' };
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('rejects oversized input and synthetic assistant-only turns before spending quota', async () => {
    const turn = (role: string, content: string) => req({ sessionId: 's', messages: [{ role, content }] });
    expect((await POST(turn('user', 'x'.repeat(131073)))).status).toBe(413);
    expect((await POST(turn('assistant', 'hello'))).status).toBe(400);
    expect(checkWindowedRateLimit).not.toHaveBeenCalled();
    expect(mocks.runBuddyTurn).not.toHaveBeenCalled();
  });

  it('400s on a missing sessionId', async () => {
    const res = await POST(req({ messages: [{ role: 'user', content: 'hi' }], locale: 'de' }));
    expect(res.status).toBe(400);
  });

  it('429s when rate limited', async () => {
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: false,
      reason: 'per_minute',
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });
    const res = await POST(
      req({ sessionId: 's1', messages: [{ role: 'user', content: 'hi' }], locale: 'de' })
    );
    expect(res.status).toBe(429);
  });

  it('400s on a sessionId containing a slash', async () => {
    const res = await POST(
      req({ sessionId: 'a/b', messages: [{ role: 'user', content: 'hi' }], locale: 'de' })
    );
    expect(res.status).toBe(400);
  });

  it('400s on an overlong sessionId', async () => {
    const res = await POST(
      req({ sessionId: 'x'.repeat(200), messages: [{ role: 'user', content: 'hi' }], locale: 'de' })
    );
    expect(res.status).toBe(400);
  });

  it('streams NDJSON when allowed', async () => {
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });
    const res = await POST(
      req({ sessionId: 's1', messages: [{ role: 'user', content: 'hi' }], locale: 'de' })
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('"type":"text"');
    expect(text).toContain('"type":"done"');
  });

  it('reports read failures separately from an empty saved list', async () => {
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });
    account.verifyIdToken.mockResolvedValueOnce({
      uid: 'u1',
      email: 'user@example.com',
      email_verified: true,
    });
    account.resolveEntitlements.mockResolvedValueOnce({ categorySlugs: new Set() });
    const request = req({ sessionId: 's1', messages: [{ role: 'user', content: 'Map?' }] });
    request.headers.set('authorization', 'Bearer tok');
    await (await POST(request)).text();
    const { listSavedSpots } = mocks.runBuddyTurn.mock.calls.at(-1)![1];
    const get = vi.fn();
    const db = {
      collection: vi.fn().mockReturnThis(),
      doc: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get,
    };
    account.getAdminFirestore.mockReturnValue(db);
    const firestoreError = new Error('Firestore unavailable');
    get.mockRejectedValueOnce(firestoreError);
    await expect(listSavedSpots('de')).resolves.toBeNull();
    expect(mocks.spotsBySlugs).not.toHaveBeenCalled();

    const sanityError = new Error('Sanity unavailable');
    get.mockResolvedValueOnce({ docs: [{ get: () => 'bar-basta' }] });
    mocks.spotsBySlugs.mockRejectedValueOnce(sanityError);
    await expect(listSavedSpots('de')).resolves.toBeNull();
    for (const error of [firestoreError, sanityError]) {
      expect(mocks.captureException).toHaveBeenCalledWith(error, {
        tags: { source: 'buddy-saved-spots' },
      });
    }

    get.mockResolvedValueOnce({ docs: [] });
    mocks.spotsBySlugs.mockResolvedValueOnce([]);
    await expect(listSavedSpots('de')).resolves.toEqual([]);
  });

  it('derives owned packs from a verified token and passes none for guests', async () => {
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });
    const body = { sessionId: 's1', messages: [{ role: 'user', content: 'hi' }], locale: 'de' };

    // Gast: kein Token, kein Besitz — jedes Pack darf.
    await (await POST(req(body))).text();
    expect(account.verifyIdToken).not.toHaveBeenCalled();
    expect(mocks.runBuddyTurn).toHaveBeenLastCalledWith(
      expect.objectContaining({ owned: undefined }),
      expect.objectContaining({ getPublicDishes: expect.any(Function) }),
      expect.anything()
    );

    // Admin-Konto: null Entitlement-Dokumente, aber isAdmin — der ganze
    // Katalog steht offen, und nur der Server weiß das.
    account.verifyIdToken.mockResolvedValue({
      uid: 'u1',
      email: 'admin@example.com',
      email_verified: true,
    });
    account.resolveEntitlements.mockResolvedValue({
      isAdmin: true,
      hasAllBerlin: false,
      categorySlugs: new Set(['pizza']),
      restaurantIds: new Set(),
      mustEatIds: new Set(),
    });
    const signed = new Request('http://localhost/api/buddy', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok' },
      body: JSON.stringify(body),
    });
    await (await POST(signed)).text();
    expect(account.verifyIdToken).toHaveBeenCalledWith('tok', true);
    expect(account.resolveEntitlements).toHaveBeenCalledWith('u1', {
      email: 'admin@example.com',
      emailVerified: true,
      admin: false,
    });
    expect(mocks.runBuddyTurn).toHaveBeenLastCalledWith(
      expect.objectContaining({ owned: { fullCatalog: true, categorySlugs: new Set(['pizza']) } }),
      expect.anything(),
      expect.anything()
    );

    // Ungültiges Token: der Chat bleibt erreichbar, nur der Besitz fehlt.
    account.verifyIdToken.mockRejectedValue(new Error('expired'));
    const stale = new Request('http://localhost/api/buddy', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer old' },
      body: JSON.stringify(body),
    });
    const res = await POST(stale);
    expect(res.status).toBe(200);
    await res.text();
    expect(mocks.runBuddyTurn).toHaveBeenLastCalledWith(
      expect.objectContaining({ owned: undefined }),
      expect.anything(),
      expect.anything()
    );
  });

  it('captures stream failures without logging request content or identifiers', async () => {
    const failure = new Error('provider unavailable');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.runBuddyTurn.mockImplementation(async function* () {
      throw failure;
    });
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });

    const res = await POST(
      req({
        sessionId: 'private-session',
        messages: [{ role: 'user', content: 'private prompt' }],
        locale: 'en',
        geo: { lat: 52.5, lng: 13.4 },
      })
    );
    const text = await res.text();

    expect(text).toContain('"type":"error"');
    expect(text).toContain('"value":"buddy_failed"');
    expect(mocks.captureException).toHaveBeenCalledWith(failure, {
      tags: { source: 'buddy-stream' },
      extra: { locale: 'en', messageCount: 1, hasGeo: true },
    });
    expect(consoleError).toHaveBeenCalledWith('Buddy stream failed', {
      source: 'buddy-stream',
      locale: 'en',
      messageCount: 1,
      hasGeo: true,
      sentryEventId: 'sentry-event-id',
    });
    const observed = JSON.stringify([
      mocks.captureException.mock.calls[0]?.[1],
      consoleError.mock.calls[0],
    ]);
    expect(observed).not.toContain('private-session');
    expect(observed).not.toContain('private prompt');
    expect(observed).not.toContain('52.5');
    expect(observed).not.toContain('13.4');
    consoleError.mockRestore();
  });

  it('tells the chat when the Anthropic balance is empty, and logs only the finding', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.runBuddyTurn.mockImplementation(async function* () {
      throw Object.assign(new Error('400 credit'), {
        status: 400,
        error: {
          error: {
            type: 'invalid_request_error',
            message: 'Your credit balance is too low to access the Anthropic API.',
          },
        },
      });
    });
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });

    const res = await POST(
      req({ sessionId: 's1', messages: [{ role: 'user', content: 'hi' }], locale: 'de' })
    );
    const text = await res.text();

    expect(text).toContain('"value":"buddy_out_of_credit"');
    expect(consoleError).toHaveBeenCalledWith(
      'Buddy stream failed',
      expect.objectContaining({ reason: 'out_of_credit' })
    );
    expect(JSON.stringify(consoleError.mock.calls[0])).not.toContain('credit balance');
    consoleError.mockRestore();
  });

  function ipReq(xff: string): Request {
    return new Request('http://localhost/api/buddy', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': xff },
      body: JSON.stringify({
        sessionId: 's1',
        messages: [{ role: 'user', content: 'hi' }],
        locale: 'de',
      }),
    });
  }

  it('applies a per-IP limit (hashed) before the session limit', async () => {
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });
    // <real client>, <App Hosting ingress>, <GFE> — the real client is 3rd-from-right
    await POST(ipReq('203.0.113.7, 35.219.200.29, 66.102.6.195'));
    const keys = vi.mocked(checkWindowedRateLimit).mock.calls.map((c) => c[0]);
    // first call is the IP bucket (hashed, never the raw IP), then the session
    expect(keys[0]).toMatch(/^buddy:ip:[a-f0-9]{40}$/);
    expect(keys[0]).not.toContain('203.0.113.7');
    expect(keys).toContain('buddy:s:s1');
  });

  it('checks the shared daily budget last, so requests a person limit rejects never spend it', async () => {
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });
    await POST(ipReq('203.0.113.7, 35.219.200.29, 66.102.6.195'));
    const keys = vi.mocked(checkWindowedRateLimit).mock.calls.map((c) => c[0]);
    expect(keys).toEqual([expect.stringMatching(/^buddy:ip:/), 'buddy:s:s1', 'buddy:global']);
  });

  it('reports an exhausted shared budget as its own reason, without running Remy', async () => {
    const allowed = {
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    };
    vi.mocked(checkWindowedRateLimit)
      .mockResolvedValueOnce(allowed)
      .mockResolvedValueOnce(allowed)
      .mockResolvedValueOnce({
        allowed: false,
        reason: 'per_day',
        state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 51 },
      });
    const res = await POST(ipReq('203.0.113.7, 35.219.200.29, 66.102.6.195'));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate_limited', reason: 'global' });
    expect(mocks.runBuddyTurn).not.toHaveBeenCalled();
  });

  it('buckets by the real client IP, ignoring spoofed leftmost values and rotating GFE hop', async () => {
    vi.mocked(checkWindowedRateLimit).mockResolvedValue({
      allowed: true,
      state: { minuteStart: 0, minuteCount: 1, dayStart: 0, dayCount: 1 },
    });
    // Same real client (203.0.113.7), different spoofed prefixes AND a rotating
    // rightmost GFE IP — both must still land in the SAME bucket.
    await POST(ipReq('1.1.1.1, 203.0.113.7, 35.219.200.29, 66.102.6.195'));
    await POST(ipReq('9.9.9.9, 203.0.113.7, 35.219.200.29, 74.125.212.169'));
    const ipKeys = vi
      .mocked(checkWindowedRateLimit)
      .mock.calls.map((c) => c[0])
      .filter((k) => k.startsWith('buddy:ip:'));
    expect(ipKeys[0]).toBe(ipKeys[1]);
  });
});

// Hop selection matches the headers Firebase App Hosting sends (captured from a
// staging probe).
describe('clientIpFromXff', () => {
  it('picks the 3rd-from-right hop (real client) for the real App Hosting shapes', () => {
    // no spoof: <client>, <ingress>, <gfe>
    expect(clientIpFromXff('78.54.222.218,35.219.200.29,66.102.6.195')).toBe('78.54.222.218');
    // 1 spoofed value prepended
    expect(clientIpFromXff('9.9.9.9,78.54.222.218,35.219.200.29,74.125.212.169')).toBe(
      '78.54.222.218'
    );
    // 2 spoofed values prepended
    expect(clientIpFromXff('1.1.1.1, 2.2.2.2,78.54.222.218,35.219.200.29,74.125.212.69')).toBe(
      '78.54.222.218'
    );
  });

  it('falls back to leftmost / x-real-ip / null for shorter shapes', () => {
    expect(clientIpFromXff('203.0.113.7, 10.0.0.1')).toBe('203.0.113.7'); // <3 hops → leftmost
    expect(clientIpFromXff('203.0.113.7')).toBe('203.0.113.7');
    expect(clientIpFromXff(null, '198.51.100.4')).toBe('198.51.100.4');
    expect(clientIpFromXff(null)).toBeNull();
    expect(clientIpFromXff('')).toBeNull();
  });
});

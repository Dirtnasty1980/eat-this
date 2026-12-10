import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminFirestore: vi.fn(),
  runTransaction: vi.fn(),
}));

/** A Firestore whose transactions the test scripts through `mocks.runTransaction`. */
const scriptedFirestore = () => ({
  collection: () => ({ doc: () => ({}) }),
  runTransaction: mocks.runTransaction,
});

/** A Firestore holding one stored document, for running the real transaction body. */
function firestoreWith(stored: Record<string, unknown> | null) {
  const written: Record<string, unknown>[] = [];
  const db = {
    collection: (name: string) => ({ doc: (key: string) => ({ path: `${name}/${key}` }) }),
    runTransaction: async (
      body: (tx: {
        get: () => Promise<{ exists: boolean; data: () => typeof stored }>;
        set: (ref: unknown, doc: Record<string, unknown>) => void;
      }) => unknown
    ) =>
      body({
        get: async () => ({ exists: stored !== null, data: () => stored }),
        set: (_ref, doc) => written.push(doc),
      }),
  };
  return { db, written };
}

vi.mock('./firebase/admin', () => ({
  getAdminFirestore: mocks.getAdminFirestore,
}));
vi.mock('firebase-admin/firestore', () => ({
  Timestamp: { fromMillis: vi.fn((value: number) => value) },
}));

import {
  allowBurst,
  checkRateLimit,
  checkRateLimitFailClosed,
  checkWindowedRateLimit,
  evaluateRateLimit,
} from './rateLimit';

describe('rate limit failure policies', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks bursts per source without accessing Firestore and expires after a minute', () => {
    vi.useFakeTimers();
    try {
      expect(allowBurst('ip-a', 1)).toBe(true);
      expect(allowBurst('ip-a', 1)).toBe(false);
      expect(allowBurst('ip-b', 1)).toBe(true);
      expect(mocks.getAdminFirestore).not.toHaveBeenCalled();
      vi.advanceTimersByTime(60_000);
      expect(allowBurst('ip-a', 1)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets a request through while Firestore is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getAdminFirestore.mockImplementation(() => {
      throw new Error('firestore unavailable');
    });

    await expect(checkRateLimit('login:test', 1, 1000)).resolves.toBe(true);
    vi.restoreAllMocks();
  });

  it('keeps the limit per instance while Firestore is down', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getAdminFirestore.mockImplementation(() => {
      throw new Error('firestore unavailable');
    });
    try {
      for (let i = 0; i < 3; i++) expect(await checkRateLimit('magic-link:email:down', 3, 60_000)).toBe(true);
      expect(await checkRateLimit('magic-link:email:down', 3, 60_000)).toBe(false);
      // Another key has its own window.
      expect(await checkRateLimit('magic-link:email:other', 3, 60_000)).toBe(true);

      vi.advanceTimersByTime(60_000);
      expect(await checkRateLimit('magic-link:email:down', 3, 60_000)).toBe(true);
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('fails closed for cost-sensitive operations', async () => {
    mocks.getAdminFirestore.mockImplementation(() => {
      throw new Error('firestore unavailable');
    });

    await expect(checkRateLimitFailClosed('import:test', 1, 1000)).resolves.toBe(false);
  });
});

const LIMITS = { perMinute: 10, perDay: 100 };

describe('evaluateRateLimit', () => {
  it('zaehlt einen Stapel auf einmal und entscheidet fuer alle zusammen', () => {
    const prev = { minuteStart: 0, minuteCount: 8, dayStart: 0, dayCount: 8 };
    expect(evaluateRateLimit(30_000, prev, LIMITS, 2).allowed).toBe(true);
    const r = evaluateRateLimit(30_000, prev, LIMITS, 3);
    expect(r.allowed).toBe(false);
    expect(r.state.minuteCount).toBe(11);
  });

  it('allows and increments a fresh session', () => {
    const r = evaluateRateLimit(1_000_000, null, LIMITS);
    expect(r.allowed).toBe(true);
    expect(r.state.minuteCount).toBe(1);
    expect(r.state.dayCount).toBe(1);
  });

  it('resets the minute window after 60s', () => {
    const prev = { minuteStart: 0, minuteCount: 10, dayStart: 0, dayCount: 10 };
    const r = evaluateRateLimit(61_000, prev, LIMITS);
    expect(r.allowed).toBe(true);
    expect(r.state.minuteCount).toBe(1);
    expect(r.state.dayCount).toBe(11);
  });

  it('blocks when the minute limit is reached within the window', () => {
    const prev = { minuteStart: 0, minuteCount: 10, dayStart: 0, dayCount: 10 };
    const r = evaluateRateLimit(30_000, prev, LIMITS);
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('per_minute');
  });

  it('blocks when the daily limit is reached even if the minute is fresh', () => {
    const prev = { minuteStart: 0, minuteCount: 0, dayStart: 0, dayCount: 100 };
    const r = evaluateRateLimit(120_000, prev, LIMITS);
    expect(r.allowed).toBe(false);
    expect(r.reason).toBe('per_day');
  });
});

/*
 * Eine Firestore-Störung darf nicht ungefangen durch den Aufrufer fliegen: Aus
 * einem Beacon, das 204 antworten soll, würde sonst ein 500 und über
 * `onRequestError` ein Vorfall in Sentry.
 */
describe('checkWindowedRateLimit unter Firestore-Ausfall', () => {
  beforeEach(() => {
    mocks.getAdminFirestore.mockImplementation(scriptedFirestore);
    mocks.runTransaction.mockReset().mockRejectedValue(new Error('UNAVAILABLE'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('laesst mit `allow` durch, statt zu werfen', async () => {
    const decision = await checkWindowedRateLimit('k', LIMITS, 'allow');
    expect(decision.allowed).toBe(true);
  });

  it('sperrt mit `deny` und benennt den Grund', async () => {
    const decision = await checkWindowedRateLimit('k', LIMITS, 'deny');
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('unavailable');
  });

  it('schreibt den Schluessel nicht ins Log — er ist ein Besucher-Hash', async () => {
    await checkWindowedRateLimit('an-ip:0123456789abcdef', LIMITS, 'allow');
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain('0123456789abcdef');
  });

  it('entscheidet im Normalfall anhand der Transaktion', async () => {
    mocks.runTransaction.mockReset().mockResolvedValue({ allowed: false, reason: 'per_day' });
    const decision = await checkWindowedRateLimit('k', LIMITS, 'deny');
    expect(decision.reason).toBe('per_day');
  });
});

describe('one collection, two shapes', () => {
  it('counts a single window in _rateLimits and blocks past the maximum', async () => {
    const now = Date.now();
    const { db, written } = firestoreWith({ windowStart: now - 1000, count: 2 });
    mocks.getAdminFirestore.mockImplementation(() => db);
    expect(await checkRateLimit('magic-link:ip:abc', 3, 60_000)).toBe(true);
    expect(written[0]).toMatchObject({ count: 3 });

    const full = firestoreWith({ windowStart: now - 1000, count: 3 });
    mocks.getAdminFirestore.mockImplementation(() => full.db);
    expect(await checkRateLimit('magic-link:ip:abc', 3, 60_000)).toBe(false);
    expect(full.written).toEqual([]);
  });

  it('never writes on a denied request or consumes daily capacity for it', async () => {
    const { db, written } = firestoreWith({ minuteStart: 0, dayStart: 0, minuteCount: 10, dayCount: 10 });
    mocks.getAdminFirestore.mockImplementation(() => db);
    expect((await checkWindowedRateLimit('blocked', LIMITS, 'deny', 5000)).allowed).toBe(false);
    expect(written).toEqual([]);
  });

  it('counts minute and day in the same collection', async () => {
    const collection = vi.fn((name: string) => ({ doc: (key: string) => ({ path: `${name}/${key}` }) }));
    const { db, written } = firestoreWith(null);
    mocks.getAdminFirestore.mockImplementation(() => ({ ...db, collection }));
    const decision = await checkWindowedRateLimit('heart:u1', LIMITS, 'deny', 5_000);
    expect(decision.allowed).toBe(true);
    expect(collection).toHaveBeenCalledWith('_rateLimits');
    expect(written[0]).toMatchObject({ minuteCount: 1, dayCount: 1, expiresAt: 5_000 + 86_400_000 });
  });

  it('starts fresh on a document of the other shape instead of counting with NaN', async () => {
    const single = firestoreWith({ minuteStart: 1, minuteCount: 9, dayStart: 1, dayCount: 9 });
    mocks.getAdminFirestore.mockImplementation(() => single.db);
    expect(await checkRateLimit('k', 1, 60_000)).toBe(true);
    expect(single.written[0]).toMatchObject({ count: 1 });

    const windowed = firestoreWith({ windowStart: 1, count: 99 });
    mocks.getAdminFirestore.mockImplementation(() => windowed.db);
    const decision = await checkWindowedRateLimit('k', LIMITS, 'deny', 5_000);
    expect(decision.state).toMatchObject({ minuteCount: 1, dayCount: 1 });
  });
});

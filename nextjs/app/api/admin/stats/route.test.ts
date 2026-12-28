import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  where: vi.fn(),
  get: vi.fn(),
  listUsers: vi.fn(),
  collectionGroup: vi.fn(),
  mapData: vi.fn(),
  activeCount: vi.fn(),
  activeSince: vi.fn(),
  heatGet: vi.fn(),
}));

vi.mock('@/lib/firebase/admin', () => ({
  getAdminAuth: () => ({ verifyIdToken: mocks.verifyIdToken, listUsers: mocks.listUsers }),
  getAdminFirestore: () => ({
    collection: (name: string) => {
      if (name === '_withdrawals') {
        return {
          where: (field: string) => ({
            count: () => ({
              get: async () => ({ data: () => ({ count: field === 'state' ? 3 : 1 }) }),
            }),
          }),
        };
      }
      if (name === 'analytics_heat') {
        const query = {
          where: (_field: unknown, op: string, value: string) => {
            mocks.where(op, value);
            return query;
          },
          get: () => mocks.heatGet(),
        };
        return { doc: () => ({ collection: () => query }) };
      }
      if (name === 'analytics_engagement' || name === 'analytics_vitals') {
        const query = { where: () => query, get: async () => ({ docs: [] }) };
        return query;
      }
      if (name === 'analytics_seen') {
        // „Gerade aktiv": ein Filter auf lastSeenAt, dann eine Zaehl-Abfrage.
        return {
          where: (_field: string, _op: string, value: { __ts: number }) => {
            mocks.activeSince(value.__ts);
            return { count: () => ({ get: () => mocks.activeCount() }) };
          },
        };
      }
      // Zwei Bereichsfilter auf der Dokument-ID, dann `get`.
      const query = {
        where: (_field: unknown, op: string, value: string) => {
          mocks.where(op, value);
          return query;
        },
        get: () => mocks.get(),
      };
      return query;
    },
    collectionGroup: (name: string) => ({
      get: () => mocks.collectionGroup(name),
      select: () => ({ get: () => mocks.collectionGroup(name) }),
    }),
  }),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldPath: { documentId: () => '__name__' },
  Timestamp: { fromMillis: (ms: number) => ({ __ts: ms }) },
}));

vi.mock('@/lib/admin/searchConsole.server', () => ({
  loadSearch: () =>
    Promise.resolve({ ok: false, reason: 'no-access', identity: 'sa@test', message: '403' }),
}));

vi.mock('@/lib/map/cached-sanity', () => ({
  getCachedMapData: () => mocks.mapData(),
}));

vi.mock('@/lib/analytics/visitorHash', () => ({
  // Ohne Argument „heute"; mit Datum der Kalendertag des Datums — so liest
  // die Route auch Anlage- und Kaufzeitpunkte damit.
  berlinDay: (now?: Date) => (now ? now.toISOString().slice(0, 10) : '2026-08-31'),
}));

import { parseRange } from '@/lib/admin/stats.server';
import { GET } from './route';

function request(headers: Record<string, string> = {}, query = '') {
  return new Request(`https://www.eatthisdot.com/api/admin/stats${query}`, { headers });
}

function snapshot(docs: { id: string; data: Record<string, unknown>; uid?: string }[]) {
  return {
    docs: docs.map((d) => ({
      id: d.id,
      data: () => d.data,
      ref: { parent: { parent: { id: d.uid ?? 'u0' } } },
    })),
  };
}

/** Ein Auth-Konto, wie listUsers es liefert — nur die Felder, die die Route liest. */
function authUser(email: string, created: string, refreshed: string, provider = 'password') {
  return {
    uid: `uid-${email}`,
    email,
    metadata: { creationTime: created, lastRefreshTime: refreshed, lastSignInTime: created },
    providerData: [{ providerId: provider }],
  };
}

/** Firestore-Timestamp-Attrappe: die Route ruft nur `toDate()`. */
function ts(iso: string) {
  return { toDate: () => new Date(iso) };
}

/** Die Grenzen, mit denen die Route gefiltert hat. */
function bounds(): { from: string; to: string } {
  const calls = mocks.where.mock.calls.slice(-2);
  return { from: calls[0]?.[1] as string, to: calls[1]?.[1] as string };
}

describe('GET /api/admin/stats', () => {
  beforeEach(() => {
    mocks.verifyIdToken.mockReset();
    mocks.where.mockReset();
    mocks.get.mockReset().mockResolvedValue(snapshot([]));
    mocks.listUsers.mockReset().mockResolvedValue({ users: [], pageToken: undefined });
    mocks.collectionGroup.mockReset().mockResolvedValue(snapshot([]));
    mocks.mapData.mockReset().mockResolvedValue({ restaurants: [], mustEats: [], categories: [] });
    mocks.activeCount.mockReset().mockResolvedValue({ data: () => ({ count: 0 }) });
    mocks.activeSince.mockReset();
    delete process.env.ADMIN_EMAILS;
    delete process.env.STATS_EXCLUDE_EMAILS;
  });

  afterEach(() => {
    delete process.env.ADMIN_EMAILS;
    delete process.env.STATS_EXCLUDE_EMAILS;
  });

  it('loads today for an explicit home heatmap range', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'admin', admin: true });
    const response = await GET(
      request({ Authorization: 'Bearer valid' }, '?only=home&from=2026-08-31&to=2026-08-31')
    );
    expect(response.status).toBe(200);
    expect(bounds()).toEqual({ from: '2026-08-31', to: '2026-08-31' });
  });

  it('loads today for an explicit article heatmap range', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'admin', admin: true });
    mocks.heatGet.mockResolvedValue({ docs: [] });
    const response = await GET(
      request(
        { Authorization: 'Bearer valid' },
        '?only=heat&path=%2Fnews%2Ftest&from=2026-08-31&to=2026-08-31'
      )
    );
    expect(response.status).toBe(200);
    expect(bounds()).toEqual({ from: '2026-08-31', to: '2026-08-31' });
  });

  it('weist Aufrufe ohne Token ab', async () => {
    const res = await GET(request());

    expect(res.status).toBe(404);
    expect(mocks.where).not.toHaveBeenCalled();
  });

  it('weist ein ungültiges Token ab', async () => {
    mocks.verifyIdToken.mockRejectedValue(new Error('expired'));

    const res = await GET(request({ authorization: 'Bearer abc' }));

    expect(res.status).toBe(404);
    expect(mocks.where).not.toHaveBeenCalled();
  });

  it('antwortet einem angemeldeten Nicht-Admin mit 404', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', email: 'gast@example.com' });

    const res = await GET(request({ authorization: 'Bearer abc' }));

    expect(res.status).toBe(404);
    expect(mocks.where).not.toHaveBeenCalled();
  });

  it('verweigert eine ADMIN_EMAILS-Adresse ohne verifizierte Mail', async () => {
    process.env.ADMIN_EMAILS = 'chef@eatthisdot.com';
    mocks.verifyIdToken.mockResolvedValue({
      uid: 'u1',
      email: 'chef@eatthisdot.com',
      email_verified: false,
    });

    const res = await GET(request({ authorization: 'Bearer abc' }));

    expect(res.status).toBe(404);
  });

  it('lässt eine verifizierte ADMIN_EMAILS-Adresse durch', async () => {
    process.env.ADMIN_EMAILS = 'chef@eatthisdot.com';
    mocks.verifyIdToken.mockResolvedValue({
      uid: 'u1',
      email: 'chef@eatthisdot.com',
      email_verified: true,
    });

    const res = await GET(request({ authorization: 'Bearer abc' }));

    expect(res.status).toBe(200);
  });

  it('liefert dem Admin-Claim die Auswertung und cacht sie nicht', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });
    mocks.get.mockResolvedValue(
      snapshot([
        { id: '2026-08-28', data: { pageviews: 50, visitors: 10, paths: { '/': 30 } } },
        { id: '2026-08-27', data: { pageviews: 100, visitors: 20, paths: { '/': 60 } } },
      ])
    );

    const res = await GET(request({ authorization: 'Bearer abc' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(body.totals).toEqual({ pageviews: 150, visitors: 30, days: 7, closedDays: 7 });
    expect(body.days).toHaveLength(7);
    expect(body.days[0].day).toBe('2026-08-24');
    expect(body.days[6].day).toBe('2026-08-30');
    expect(body.range).toEqual({
      start: '2026-08-24',
      end: '2026-08-30',
      days: 7,
      today: '2026-08-31',
      includesToday: false,
    });
    expect(body.funnel.stages.map((s: { key: string }) => s.key)).toEqual([
      'free',
      'account',
      'onsite',
      'packs',
    ]);
  });

  it('begrenzt Startseiten-Details auf den gewählten Zeitraum', async () => {
    mocks.verifyIdToken.mockResolvedValue({ admin: true });
    mocks.get.mockResolvedValue({ docs: [] });
    await GET(
      request({ Authorization: 'Bearer valid' }, '?only=home&from=2026-08-20&to=2026-08-25')
    );
    expect(mocks.where).toHaveBeenCalledWith('<=', '2026-08-25');
    expect(mocks.where).not.toHaveBeenCalledWith('<=', '2026-08-31');
  });

  it('liefert ausgewählte Heatmaps nur nach der Admin-Prüfung und akzeptiert keine privaten Seiten', async () => {
    mocks.verifyIdToken.mockResolvedValue({ admin: true });
    mocks.heatGet.mockResolvedValue({
      docs: [{ data: () => ({ heat: { phone: { content: { '1_2': 3 } } } }) }],
    });
    const response = await GET(
      request({ Authorization: 'Bearer valid' }, '?only=heat&path=%2Fnews%2Ftest&device=phone')
    );
    expect(response.status).toBe(200);
    expect((await response.json()).heat.heat.content['1_2']).toBe(3);
    expect(
      (await GET(request({ Authorization: 'Bearer valid' }, '?only=heat&path=%2Fprofile'))).status
    ).toBe(400);
    mocks.verifyIdToken.mockResolvedValue({ admin: false });
    expect(
      (await GET(request({ Authorization: 'Bearer invalid' }, '?only=heat&path=%2Fnews%2Ftest')))
        .status
    ).toBe(404);
  });

  it('nimmt den Tag aus der Dokument-ID, nicht aus dem Feld', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });
    mocks.get.mockResolvedValue(
      snapshot([{ id: '2026-08-28', data: { day: '1999-01-01', pageviews: 5 } }])
    );

    const body = await (await GET(request({ authorization: 'Bearer abc' }))).json();

    expect(body.days.find((d: { pageviews: number }) => d.pageviews === 5)?.day).toBe('2026-08-28');
  });

  it('holt doppelt so weit zurück wie angefragt — für den Vorperiodenvergleich', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });

    await GET(request({ authorization: 'Bearer abc' }, '?days=7'));

    // 14 Tage zurück: 7 für das Fenster, 7 für den Vergleich davor — bis gestern.
    expect(bounds()).toEqual({ from: '2026-08-17', to: '2026-08-30' });
  });

  it('teilt die Dokumente in Zeitraum und Vorperiode', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });
    mocks.get.mockResolvedValue(
      snapshot([
        { id: '2026-08-20', data: { visitors: 10 } }, // vor dem Fenster
        { id: '2026-08-30', data: { visitors: 40 } }, // im Fenster (ab 24.08.)
      ])
    );

    const body = await (await GET(request({ authorization: 'Bearer abc' }, '?days=7'))).json();

    expect(body.totals.visitors).toBe(40);
    expect(body.period).toBeNull();
    expect(body.previousDays.find((d: { day: string }) => d.day === '2026-08-20').visitors).toBe(
      10
    );
  });

  it('deckelt den days-Parameter und fällt bei Unsinn auf 7 zurück', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });

    await GET(request({ authorization: 'Bearer abc' }, '?days=99999'));
    expect(bounds().from).toBe('2024-08-31'); // 2 × 365 Tage

    await GET(request({ authorization: 'Bearer abc' }, '?days=schwurbel'));
    expect(bounds().from).toBe('2026-08-17'); // 2 × 7 Tage
  });

  it('nimmt ein eigenes Fenster über from und to — und schneidet die Vorperiode davor', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });
    mocks.get.mockResolvedValue(
      snapshot([
        { id: '2026-08-10', data: { visitors: 3 } }, // Vorperiode
        { id: '2026-08-20', data: { visitors: 7 } }, // im Fenster
        { id: '2026-08-31', data: { visitors: 99 } }, // nach dem Fenster — kommt vom Mock, nicht von Firestore
      ])
    );

    const body = await (
      await GET(request({ authorization: 'Bearer abc' }, '?from=2026-08-15&to=2026-08-21'))
    ).json();

    expect(bounds()).toEqual({ from: '2026-08-08', to: '2026-08-21' });
    expect(body.range).toMatchObject({ start: '2026-08-15', end: '2026-08-21', days: 7 });
    expect(body.totals.visitors).toBe(7);
    expect(body.period).toBeNull();
  });

  it('zählt Konten aus Firebase Auth — ohne das Admin-Konto, mit Karten, Käufen und Favoriten', async () => {
    process.env.ADMIN_EMAILS = 'chef@eatthisdot.com';
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });
    mocks.listUsers.mockResolvedValue({
      users: [
        authUser('chef@eatthisdot.com', '2026-07-01T10:00:00Z', '2026-08-31T10:00:00Z'),
        {
          ...authUser('claim-admin@example.com', '2026-08-29T10:00:00Z', '2026-08-30T10:00:00Z'),
          customClaims: { admin: true },
        },
        authUser('a@example.com', '2026-08-29T10:00:00Z', '2026-08-30T10:00:00Z', 'google.com'),
        authUser('b@example.com', '2026-07-01T10:00:00Z', '2026-07-02T10:00:00Z'),
      ],
      pageToken: undefined,
    });
    mocks.collectionGroup.mockImplementation((name: string) => {
      const a = 'uid-a@example.com';
      const b = 'uid-b@example.com';
      if (name === 'favorites') return snapshot([{ id: 'f1', data: {}, uid: a }]);
      // Der Betreiber und ein Seed-Dokument ohne Konto: beide stehen in den
      // Unter-Sammlungen, keins darf in Umsatz, Karten oder Einladungen.
      const chef = 'uid-chef@eatthisdot.com';
      const orphan = 'uid-seed-2026-05';
      if (name === 'entitlements') {
        return snapshot([
          {
            id: 'category-pizza',
            data: {
              purchasedAt: ts('2026-08-30T12:00:00Z'),
              stripeSessionId: 'cs_1',
              type: 'category',
            },
            uid: a,
          },
          {
            id: 'starter',
            data: { purchasedAt: ts('2026-08-30T12:00:00Z'), source: 'signup', type: 'starter' },
            uid: a,
          },
          {
            id: 'all-berlin',
            data: {
              purchasedAt: ts('2026-08-30T12:00:00Z'),
              stripeSessionId: 'cs_test',
              type: 'all',
            },
            uid: chef,
          },
          {
            id: 'starter',
            data: { purchasedAt: ts('2026-08-30T12:00:00Z'), source: 'signup', type: 'starter' },
            uid: orphan,
          },
        ]);
      }
      if (name === 'unlockedMustEats') {
        return snapshot([
          { id: 'm1', data: { unlockedAt: ts('2026-08-30T12:00:00Z') }, uid: b },
          {
            id: 'm2',
            data: {
              firstUnlockedAt: ts('2026-07-30T12:00:00Z'),
              unlockedAt: ts('2026-08-29T12:00:00Z'),
            },
            uid: b,
          },
          { id: 'm3', data: { unlockedAt: ts('2026-08-30T12:00:00Z') }, uid: chef },
        ]);
      }
      if (name === 'referralBonuses') {
        return snapshot([
          {
            id: 'invited-by',
            data: { createdAt: ts('2026-08-29T12:00:00Z'), source: 'invited-by' },
            uid: a,
          },
          {
            id: 'invited-x',
            data: { createdAt: ts('2026-08-29T12:00:00Z'), source: 'invited' },
            uid: b,
          },
          {
            id: 'invited-by',
            data: { createdAt: ts('2026-08-29T12:00:00Z'), source: 'invited-by' },
            uid: orphan,
          },
        ]);
      }
      return snapshot([
        {
          id: 'category-pizza',
          data: { createdAt: ts('2026-08-30T12:00:00Z'), status: 'open', sessionId: 'cs_1' },
          uid: a,
        },
        {
          id: 'all-berlin',
          data: { createdAt: ts('2026-08-30T12:00:00Z'), status: 'completed' },
          uid: chef,
        },
      ]);
    });

    const res = await GET(request({ authorization: 'Bearer abc' }, '?days=7'));
    const body = await res.json();

    expect(body.accounts).toMatchObject({
      total: 2,
      newInWindow: 1,
      activeInWindow: 1,
      active: { day: 0, week: 1, month: 1 },
      google: 1,
      email: 1,
      withFavorites: 1,
      starterPacks: { total: 1, inWindow: 1 },
      reveals: { total: 2, inWindow: 1 },
      referrals: { total: 1, inWindow: 1 },
      purchases: {
        total: 1,
        inWindow: 1,
        byPack: [{ packId: 'category-pizza', name: 'Pizza', count: 1, revenueCents: 299 }],
      },
      revenue: { totalCents: 299, inWindowCents: 299 },
      checkouts: { inWindow: 1, open: 0, completed: 1 },
      people: { accounts: 2, withStarterPack: 1, withReveal: 1, withReferral: 1, buyers: 1 },
    });
  });

  it('lässt Test-Konten aus STATS_EXCLUDE_EMAILS weg — samt ihrer Karten und Käufe', async () => {
    process.env.STATS_EXCLUDE_EMAILS = ' Test@Example.com , ';
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });
    mocks.listUsers.mockResolvedValue({
      users: [
        authUser('test@example.com', '2026-08-29T10:00:00Z', '2026-08-30T10:00:00Z'),
        authUser('a@example.com', '2026-08-29T10:00:00Z', '2026-08-30T10:00:00Z'),
      ],
      pageToken: undefined,
    });
    mocks.collectionGroup.mockImplementation((name: string) =>
      snapshot(
        name === 'entitlements'
          ? [
              {
                id: 'starter',
                data: { purchasedAt: ts('2026-08-30T12:00:00Z'), type: 'starter' },
                uid: 'uid-test@example.com',
              },
            ]
          : []
      )
    );

    const body = await (await GET(request({ authorization: 'Bearer abc' }, '?days=7'))).json();

    expect(body.accounts).toMatchObject({ total: 1, starterPacks: { total: 0 } });
  });

  it('macht ein Test-Konto nicht zum Admin', async () => {
    process.env.STATS_EXCLUDE_EMAILS = 'test@example.com';
    mocks.verifyIdToken.mockResolvedValue({
      uid: 'u1',
      email: 'test@example.com',
      email_verified: true,
    });

    const res = await GET(request({ authorization: 'Bearer abc' }));

    expect(res.status).toBe(404);
  });

  it('liefert den Katalog aus Sanity — und null, wenn Sanity nicht antwortet', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', admin: true });
    mocks.mapData.mockResolvedValue({
      restaurants: [{ _id: 'r1', categories: [{ slug: 'pizza', name: 'Pizza' }] }],
      mustEats: [{ _id: 'm1', restaurant: { _id: 'r1' }, revealedForAnon: true }],
      categories: [{ slug: 'pizza', name: 'Pizza' }],
    });

    let body = await (await GET(request({ authorization: 'Bearer abc' }))).json();
    expect(body.deck).toMatchObject({ cards: 1, publicCards: 1, spots: 1 });
    expect(body.deck.byCategory[0]).toMatchObject({ slug: 'pizza', cards: 1, sellable: true });

    mocks.mapData.mockRejectedValue(new Error('sanity down'));
    body = await (await GET(request({ authorization: 'Bearer abc' }))).json();
    expect(body.deck).toBeNull();
    expect(body.totals).toBeDefined();
  });
});

describe('GET /api/admin/stats — gerade aktiv', () => {
  beforeEach(() => {
    mocks.verifyIdToken.mockReset().mockResolvedValue({ uid: 'u1', admin: true });
    mocks.where.mockReset();
    mocks.get.mockReset().mockResolvedValue(snapshot([]));
    mocks.listUsers.mockReset().mockResolvedValue({ users: [], pageToken: undefined });
    mocks.collectionGroup.mockReset().mockResolvedValue(snapshot([]));
    mocks.mapData.mockReset().mockResolvedValue({ restaurants: [], mustEats: [], categories: [] });
    mocks.activeCount.mockReset().mockResolvedValue({ data: () => ({ count: 7 }) });
    mocks.activeSince.mockReset();
  });

  it('zählt Prüfwerte mit Aktivität in den letzten 30 Minuten', async () => {
    const before = Date.now();
    const res = await GET(request({ authorization: 'Bearer abc' }));
    const body = await res.json();

    expect(body.live).toMatchObject({ activeNow: 7, minutes: 30 });
    const after = Date.now();
    // Die Route nimmt „jetzt" irgendwann zwischen before und after.
    const since = mocks.activeSince.mock.calls[0][0] as number;
    expect(since).toBeGreaterThanOrEqual(before - 30 * 60_000);
    expect(since).toBeLessThanOrEqual(after - 30 * 60_000);
  });

  it('counts only pending guest packs, never legacy packs belonging to users', async () => {
    mocks.collectionGroup.mockResolvedValueOnce({
      docs: [
        'users/test/packs/a',
        '_pendingGuestPacks/hash/packs/b',
        '_pendingGuestPacks/hash/packs/c',
      ].map((path) => ({ ref: { path } })),
    });
    const res = await GET(request({ authorization: 'Bearer abc' }, '?only=orders'));
    expect(await res.json()).toEqual({ pendingGuest: 2, open: 3, unsent: 1 });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(mocks.listUsers).not.toHaveBeenCalled();
  });

  it('hides order counts from verified customers', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', email_verified: true });
    const res = await GET(request({ authorization: 'Bearer abc' }, '?only=orders'));
    expect(res.status).toBe(404);
  });

  it('liefert mit ?only=live nur die Live-Zahl, ohne das Fenster zu rechnen', async () => {
    const res = await GET(request({ authorization: 'Bearer abc' }, '?only=live'));
    const body = await res.json();

    expect(body).toEqual({ live: expect.objectContaining({ activeNow: 7 }) });
    expect(mocks.where).not.toHaveBeenCalled();
    expect(mocks.listUsers).not.toHaveBeenCalled();
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('verrät die Live-Zahl keinem Nicht-Admin', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', email: 'gast@example.com' });

    const res = await GET(request({ authorization: 'Bearer abc' }, '?only=live'));

    expect(res.status).toBe(404);
    expect(mocks.activeCount).not.toHaveBeenCalled();
  });

  it('reißt das Brett nicht, wenn die Zählabfrage scheitert', async () => {
    mocks.activeCount.mockRejectedValue(new Error('FAILED_PRECONDITION'));

    const res = await GET(request({ authorization: 'Bearer abc' }));

    expect(res.status).toBe(200);
    expect((await res.json()).live).toBeNull();
  });
});

describe('parseRange', () => {
  const today = '2026-08-31';
  const params = (query: string) => new URLSearchParams(query);

  it('nimmt from/to, kappt die Zukunft auf heute und begrenzt auf ein Jahr', () => {
    expect(parseRange(params('from=2026-08-01&to=2026-08-10'), today)).toEqual({
      start: '2026-08-01',
      end: '2026-08-10',
      days: 10,
    });
    expect(parseRange(params('from=2026-08-25&to=2026-09-30'), today)).toEqual({
      start: '2026-08-25',
      end: '2026-08-31',
      days: 7,
    });
    expect(parseRange(params('from=2020-01-01&to=2026-08-31'), today).days).toBe(365);
  });

  it('fällt bei kaputten oder verdrehten Daten auf days zurück', () => {
    expect(parseRange(params('from=2026-08-20&to=2026-08-10&days=7'), today)).toEqual({
      start: '2026-08-24',
      end: '2026-08-30',
      days: 7,
    });
    expect(parseRange(params('from=gestern&to=heute'), today).days).toBe(7);
  });
});

describe('ungültige Kalendertage', () => {
  it.each(['2026-02-30', '2026-13-01', '2026-00-01'])(
    'ignoriert %s statt den Zeitraum still zu verschieben',
    (from) => {
      expect(parseRange(new URLSearchParams({ from, to: '2026-12-31' }), '2026-10-30')).toEqual({
        start: '2026-10-23',
        end: '2026-10-29',
        days: 7,
      });
    }
  );
});

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  catalogSize: 30,
  previous: null as string[] | null,
  update: vi.fn(),
  created: [] as unknown[],
  createThrows: null as { code: number } | null,
}));

vi.mock('@/lib/firebase/admin', () => ({
  getAdminAuth: () => ({ verifyIdToken: mocks.verifyIdToken }),
  getAdminFirestore: () => ({
    collection: () => ({
      doc: () => ({
        collection: () => ({
          doc: () => ({
            get: async () => ({
              exists: mocks.previous !== null,
              updateTime: 'version',
              data: () =>
                mocks.previous
                  ? { type: 'starter', source: 'signup', mustEatIds: mocks.previous }
                  : undefined,
            }),
            update: mocks.update,
            create: async (data: unknown) => {
              if (mocks.createThrows) throw mocks.createThrows;
              mocks.created.push(data);
            },
          }),
        }),
      }),
    }),
  }),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'ts' },
}));

vi.mock('@/lib/map/cached-sanity', () => ({
  getCachedMapData: async () => ({
    restaurants: [],
    mustEats: Array.from({ length: mocks.catalogSize }, (_, i) => ({
      _id: `m${String(i + 1).padStart(2, '0')}`,
      dish: `Dish ${i + 1}`,
      restaurant: { _id: `r${i}`, name: `Spot ${i + 1}` },
    })),
    categories: [],
  }),
}));

vi.mock('@/lib/firebase/entitlements', () => ({
  resolveEntitlements: async () => ({
    isAdmin: false,
    hasAllBerlin: false,
    categorySlugs: new Set(),
    mustEatIds: new Set(),
  }),
}));

vi.mock('@/lib/firebase/unlockedMustEats.server', () => ({
  getUnlockedMustEatIds: async () => new Set<string>(),
}));

const faceUp = vi.hoisted(() => ({ ids: new Set<string>() }));
vi.mock('@/lib/map/visible-restaurants.server', () => ({
  composeAccountSurface: async () => ({
    restaurants: [],
    mustEats: [],
    faceUpIds: faceUp.ids,
    fullCatalog: false,
  }),
}));

const capability = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock('@/lib/must-eat/premium-access', () => ({
  setPremiumAccessCookie: capability.set,
}));

import { POST, PATCH } from '@/app/api/starter-pack/route';
import { STARTER_PACK_CARDS } from '@/lib/starter-pack';

function req(token: string | null = 'tok', body?: Record<string, unknown>): Request {
  const headers = new Headers();
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (body) headers.set('content-type', 'application/json');
  return new Request('https://x/api/starter-pack', {
    method: 'POST',
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

beforeEach(() => {
  mocks.verifyIdToken.mockReset();
  mocks.verifyIdToken.mockResolvedValue({ email_verified: true, uid: 'u1', email: 'u@x.com' });
  mocks.catalogSize = 30;
  mocks.previous = null;
  mocks.update.mockReset();
  mocks.created = [];
  mocks.createThrows = null;
  faceUp.ids = new Set<string>();
  capability.set.mockReset();
});

describe('/api/starter-pack', () => {
  it('reserves the one-time grant until the catalog is available', async () => {
    mocks.catalogSize = 0;
    expect((await POST(req('tok', { mustEatId: 'm27' }))).status).toBe(503);
    expect(mocks.created).toHaveLength(0);

    mocks.catalogSize = 30;
    const granted = await POST(req('tok', { mustEatId: 'm27' }));
    expect((await granted.json()).faceUpIds[0]).toBe('m27');
    expect(mocks.created).toHaveLength(1);
  });

  it('rejects anonymous callers', async () => {
    const res = await POST(req(null));
    expect(res.status).toBe(401);
    expect(mocks.created).toHaveLength(0);
  });

  it('does not issue a starter pack for a password signup without email verification', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ uid: 'u1', email_verified: false });
    expect((await POST(req())).status).toBe(401);
    expect(mocks.created).toHaveLength(0);
  });

  it('rejects an invalid token', async () => {
    mocks.verifyIdToken.mockRejectedValueOnce(new Error('expired'));
    expect((await POST(req())).status).toBe(401);
  });

  /* Zwanzig Karten, alle offen, jede nur einmal. */
  it('grants the pack once: all cards face up, no duplicates', async () => {
    const res = await POST(req());

    expect(res.status).toBe(200);
    const body = await res.json();
    const doc = mocks.created[0] as {
      type: string;
      source: string;
      mustEatIds: string[];
    };
    expect(body).toEqual({
      granted: true,
      count: STARTER_PACK_CARDS,
      faceUpIds: doc.mustEatIds,
      cardLabels: Object.fromEntries(
        doc.mustEatIds.map((id) => {
          const n = Number(id.slice(1));
          return [id, `Dish ${n}, Spot ${n}`];
        })
      ),
      wanted: false,
    });
    expect(doc.type).toBe('starter');
    expect(doc.source).toBe('signup');
    expect(doc.mustEatIds).toHaveLength(STARTER_PACK_CARDS);
    expect(new Set(doc.mustEatIds).size).toBe(STARTER_PACK_CARDS);
  });

  /* Die Anmelde-Tafel auf der Map verspricht „diese ist dabei" — die Karte,
     die der Gast angetippt hat, liegt garantiert offen im Pack, nicht
     irgendwo und nicht per Zufall. */
  it('puts the card the guest tapped face up, first', async () => {
    const res = await POST(req('tok', { mustEatId: 'm27' }));

    expect((await res.json()).wanted).toBe(true);
    const doc = mocks.created[0] as { mustEatIds: string[] };
    expect(doc.mustEatIds[0]).toBe('m27');
    expect(doc.mustEatIds).toHaveLength(STARTER_PACK_CARDS);
    expect(new Set(doc.mustEatIds).size).toBe(STARTER_PACK_CARDS);
  });

  /* Eine Karte, die es nicht gibt oder die schon offen liegt, bricht nichts:
     das Pack wird gezogen wie immer, das Versprechen gilt als nicht gegeben. */
  it('ignores a wanted card that is unknown or already face up', async () => {
    faceUp.ids = new Set(['m01']);

    const res = await POST(req('tok', { mustEatId: 'm01' }));

    expect((await res.json()).wanted).toBe(false);
    const doc = mocks.created[0] as { mustEatIds: string[] };
    expect(doc.mustEatIds).not.toContain('m01');
    expect(doc.mustEatIds).toHaveLength(STARTER_PACK_CARDS);
  });

  /* Was ohnehin für jeden offen liegt, ist kein Geschenk — sonst besteht das
     Pack zum Teil aus Karten, die der Beschenkte schon sieht, und fühlt sich
     kleiner an, als es ist. */
  it('never hands out a card that is already face up for this account', async () => {
    faceUp.ids = new Set(['m01', 'm02', 'm03']);

    await POST(req());

    const doc = mocks.created[0] as { mustEatIds: string[] };
    for (const id of ['m01', 'm02', 'm03']) expect(doc.mustEatIds).not.toContain(id);
  });

  it('adds 20 distinct cards on top of the ten public cards', async () => {
    const publicIds = Array.from({ length: 10 }, (_, i) => `m${String(i + 1).padStart(2, '0')}`);
    faceUp.ids = new Set(publicIds);

    const response = await POST(req());
    expect(await response.json()).toMatchObject({ granted: true, count: 20 });
    const doc = mocks.created[0] as { mustEatIds: string[] };
    const added = doc.mustEatIds;
    expect(added).toHaveLength(20);
    expect(new Set([...publicIds, ...added]).size).toBe(30);
    for (const id of publicIds) expect(added).not.toContain(id);
  });

  /* Reicht der Stapel nicht, gibt es, was übrig ist. */
  it('gives out what is left when the deck is smaller than the pack', async () => {
    faceUp.ids = new Set(
      Array.from({ length: 22 }, (_, i) => `m${String(i + 1).padStart(2, '0')}`)
    );

    const res = await POST(req());

    const doc = mocks.created[0] as { mustEatIds: string[] };
    expect(await res.json()).toEqual({
      granted: true,
      count: 8,
      faceUpIds: doc.mustEatIds,
      cardLabels: Object.fromEntries(
        doc.mustEatIds.map((id) => {
          const n = Number(id.slice(1));
          return [id, `Dish ${n}, Spot ${n}`];
        })
      ),
      wanted: false,
    });
  });

  it('fills only the missing slots without opening a second pack', async () => {
    mocks.previous = Array.from({ length: 14 }, (_, i) => 'm' + (i + 11));
    faceUp.ids = new Set(
      Array.from({ length: 10 }, (_, i) => 'm' + String(i + 1).padStart(2, '0'))
    );
    const res = await POST(req());
    expect(await res.json()).toEqual({ granted: false, reason: 'topped_up', count: 6 });
    const [data, guard] = mocks.update.mock.calls[0];
    expect(guard).toEqual({ lastUpdateTime: 'version' });
    expect(data.mustEatIds.slice(0, 14)).toEqual(mocks.previous);
    expect(data.mustEatIds).toHaveLength(20);
    expect(new Set([...faceUp.ids, ...data.mustEatIds]).size).toBe(30);
    expect(mocks.created).toHaveLength(0);
    expect(new Set(capability.set.mock.calls[0][1]).size).toBe(30);
  });

  it('does not replace a concurrent top-up or issue its discarded cards', async () => {
    mocks.previous = ['m11'];
    mocks.update.mockRejectedValueOnce({ code: 9 });
    const res = await POST(req());
    expect(await res.json()).toEqual({ granted: false, reason: 'already_claimed' });
    expect(capability.set).not.toHaveBeenCalled();
  });

  it('leaves a partial pack alone until new cards are available', async () => {
    mocks.previous = ['m11'];
    faceUp.ids = new Set(
      Array.from({ length: 30 }, (_, i) => 'm' + String(i + 1).padStart(2, '0'))
    );
    const res = await POST(req());
    expect(await res.json()).toEqual({ granted: false, reason: 'already_claimed' });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  /* Die Tour zeigt beim Oeffnen die echten offenen Karten — deren Bilder
     liefert die Bild-Route nur mit der Capability. Sie deckt das bisher
     Offene UND das Pack, sonst verloere die Map ihre Bilder. */
  it('frees the images of the new face-up cards along with everything already open', async () => {
    faceUp.ids = new Set(['m01']);

    await POST(req());

    const doc = mocks.created[0] as { mustEatIds: string[] };
    const [, ids, subject] = capability.set.mock.calls[0];
    expect(subject).toBe('u1');
    expect(new Set(ids)).toEqual(new Set(['m01', ...doc.mustEatIds]));
  });

  it('still answers "granted" when the capability cannot be signed', async () => {
    capability.set.mockImplementation(() => {
      throw new Error('PREMIUM_ACCESS_SIGNING_KEY is not configured');
    });

    const res = await POST(req());

    expect(res.status).toBe(200);
    expect((await res.json()).granted).toBe(true);
  });

  it('says "already claimed" instead of granting a second pack', async () => {
    mocks.previous = Array.from({ length: 20 }, (_, i) => 'm' + (i + 11));

    const res = await POST(req());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ granted: false, reason: 'already_claimed' });
    expect(mocks.created).toHaveLength(0);
  });

  /* Der Vorab-Blick oben ist nur eine Abkürzung. Zwei Tabs, die sich
     gleichzeitig anmelden, kommen beide daran vorbei — verbindlich ist das
     `create()`, das auf einem belegten Pfad fehlschlägt. */
  it('holds the line when two sign-ins race past the cheap check', async () => {
    mocks.createThrows = { code: 6 };

    const res = await POST(req());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ granted: false, reason: 'already_claimed' });
  });
});

it.each([false, true])('rejects oversized JSON before processing (declared length %s)', async (declared) => {
  const request = new Request('https://example.org/api/starter-pack', {
    method: 'POST',
    headers: { authorization: 'Bearer tok', ...(declared ? { 'content-length': '3000' } : {}) },
    body: JSON.stringify({ padding: 'ä'.repeat(1100) }),
  });
  expect((await POST(request)).status).toBe(413);
});

describe('starter cover', () => {
  it('rejects oversized or malformed cover requests before writing', async () => {
    expect((await PATCH(req('tok', { padding: 'ä'.repeat(1100) }))).status).toBe(413);
    const broken = new Request('https://example.org/api/starter-pack', {
      method: 'PATCH',
      headers: { authorization: 'Bearer tok' },
      body: '{',
    });
    expect((await PATCH(broken)).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('requires a verified account and a card from this account’s pack', async () => {
    expect((await PATCH(req(null))).status).toBe(401);
    expect((await PATCH(req('tok', { coverFrontId: 'a' }))).status).toBe(400);
    mocks.previous = ['a', 'b', 'c'];
    expect((await PATCH(req('tok', { coverFrontId: 'outside' }))).status).toBe(400);
    expect((await PATCH(req('tok', { coverFrontId: 1 }))).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('updates only the front card, never grants or replaces cards', async () => {
    mocks.previous = ['a', 'b', 'c'];
    expect((await PATCH(req('tok', { coverFrontId: 'a' }))).status).toBe(204);
    expect(mocks.update).not.toHaveBeenCalled();
    expect((await PATCH(req('tok', { coverFrontId: 'b', mustEatIds: ['other'] }))).status).toBe(
      204
    );
    expect(mocks.verifyIdToken).toHaveBeenCalledWith('tok', true);
    expect(mocks.update).toHaveBeenCalledWith({ coverFrontId: 'b' }, { lastUpdateTime: 'version' });
    expect(mocks.created).toHaveLength(0);
    expect(capability.set).not.toHaveBeenCalled();
  });
});

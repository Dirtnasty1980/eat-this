import { afterEach, describe, expect, it, vi } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import type { Entitlement } from '@/lib/firebase/entitlements';

const state = vi.hoisted(() => ({
  getCachedArchivedMustEats: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/map/cached-sanity', () => ({
  getCachedArchivedMustEats: state.getCachedArchivedMustEats,
}));


import { reduceEntitlements } from '@/lib/firebase/entitlements';
import { getCollectedArchivedMustEats } from './archive.server';

const uid = 'collector';
const retiredAt = '2026-12-05T10:00:00Z';
const cutoff = Date.parse(retiredAt);
const card = {
  _id: 'card',
  order: 12,
  restaurant: { _id: 'restaurant', name: 'Spot', slug: 'spot', lat: 0, lng: 0 },
  retiredAt,
  categorySlugs: ['pizza'],
  revealedForAnon: true,
};

function entitlement(type: Entitlement['type'], at: number, mustEatIds: string[] = []): Entitlement {
  return {
    type,
    purchasedAt: Timestamp.fromMillis(at),
    slug: type === 'category' ? 'pizza' : null,
    mustEatIds,
    stripeSessionId: null,
    source: type === 'starter' ? 'signup' : 'stripe',
  };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('Must-Eat-Archiv', () => {
  it.each([
    ['Starter Pack', entitlement('starter', cutoff - 1, ['card'])],
    ['Kategoriepack', entitlement('category', cutoff - 1)],
    ['Ganz Berlin', entitlement('all-berlin', cutoff - 1)],
  ])('behält eine Karte aus %s, wenn sie vor der Schließung erworben wurde', async (_label, pack) => {
    state.getCachedArchivedMustEats.mockResolvedValue([card]);

    const cards = await getCollectedArchivedMustEats(uid, reduceEntitlements([pack]), new Map());

    expect(cards).toEqual([
      { _id: card._id, order: card.order, restaurant: card.restaurant, archived: true },
    ]);
  });

  it('macht eine zuvor öffentlich gezeigte Karte nicht zum Besitz neuer Konten', async () => {
    state.getCachedArchivedMustEats.mockResolvedValue([card]);

    expect(await getCollectedArchivedMustEats(uid, reduceEntitlements([]), new Map())).toEqual([]);
  });

  it('berücksichtigt den Zeitpunkt von Aufdeckungen, Einladungsboni und Paketkäufen', async () => {
    state.getCachedArchivedMustEats.mockResolvedValue([card]);

    const laterPack = entitlement('all-berlin', cutoff, ['card']);
    const bonus = { mustEatIds: ['card'], createdAt: Timestamp.fromMillis(cutoff - 1) };
    const priorReveal = new Map([['card', cutoff - 1]]);
    const laterReveal = new Map([['card', cutoff]]);
    expect(await getCollectedArchivedMustEats(uid, reduceEntitlements([laterPack]), priorReveal)).toHaveLength(1);

    expect(await getCollectedArchivedMustEats(uid, reduceEntitlements([laterPack]), laterReveal)).toEqual([]);
    expect(await getCollectedArchivedMustEats(uid, reduceEntitlements([], [bonus]), laterReveal)).toHaveLength(1);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const set = vi.fn();
const ref = {};
const unlockedDoc = vi.fn(() => ref);
const readField = vi.fn<(name: string) => unknown>();
const get = vi.fn().mockResolvedValue({ get: readField });
const unlockedCollection = { doc: unlockedDoc };
const userDoc = { collection: vi.fn(() => unlockedCollection) };

vi.mock('./admin', () => ({
  getAdminFirestore: () => ({
    collection: () => ({ doc: () => userDoc }),
    runTransaction: (run: (tx: { get: typeof get; set: typeof set }) => Promise<void>) =>
      run({ get, set }),
  }),
}));

import { unlockMustEat } from './unlockedMustEats.server';

beforeEach(() => {
  vi.clearAllMocks();
  readField.mockReset();
});

const card = { _id: 'm1', restaurant: { _id: 'r1', name: 'Restaurant', slug: 'restaurant', lat: 1, lng: 2 } };

describe('unlockMustEat', () => {
  it('persists only non-sensitive metadata and replaces legacy payloads', async () => {
    await unlockMustEat('user-1', card);

    expect(unlockedDoc).toHaveBeenCalledWith('m1');
    expect(set).toHaveBeenCalledOnce();
    expect(set.mock.calls[0][0]).toBe(ref);
    expect(set.mock.calls[0][1]).toEqual({
      restaurantId: 'r1',
      unlockedAt: expect.anything(),
      firstUnlockedAt: expect.anything(),
    });
    expect(set.mock.calls[0]).toHaveLength(2);
  });
});


it('preserves the first reveal date when a previously unlocked legacy card is revealed again', async () => {
  const first = { toMillis: () => 1 };
  readField.mockImplementation((name) => name === 'unlockedAt' ? first : undefined);

  await unlockMustEat('user-1', card);

  expect(set.mock.calls[0][1]).toMatchObject({ firstUnlockedAt: first });
});

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initializeApp, deleteApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { claimGuestPacks, verifiedGuestUid, pendingPacks } from '@/lib/guest-packs';
import { assembleAndWriteEntitlement, markGuestMagicLinkSent } from '@/lib/stripe-fulfill';
import { revokeEntitlementForPayment } from '@/lib/stripe-revoke';

const state = vi.hoisted(() => ({ db: null as Firestore | null, lookup: vi.fn(), list: vi.fn() }));
vi.mock('@/lib/firebase/admin', () => ({
  getAdminFirestore: () => state.db,
  getAdminAuth: () => ({ getUserByEmail: state.lookup }),
}));
vi.mock('@/lib/stripe', () => ({ getStripe: () => ({ checkout: { sessions: { list: state.list } } }) }));
vi.mock('@/lib/sanity', () => ({ client: { fetch: vi.fn() } }));

describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('guest purchase ownership', () => {
  let app: App;
  beforeAll(() => {
    app = initializeApp({ projectId: 'demo-eat-this-guest' }, 'guest-' + randomUUID());
    state.db = getFirestore(app);
  });
  afterAll(async () => { if (app) await deleteApp(app); });

  function purchase() {
    const id = randomUUID();
    const email = id + '@example.invalid';
    const order = { uid: null, pendingEmail: email, packId: 'all-berlin', stripeSessionId: 'cs_' + id };
    const owned = (uid: string) => state.db!.doc('users/' + uid + '/entitlements/all-berlin');
    state.lookup.mockResolvedValue({ uid: 'fake-' + id, email, emailVerified: false });
    state.list.mockResolvedValue({ data: [{ id: order.stripeSessionId, metadata: { packId: order.packId }, customer_details: { email } }] });
    return { id, email, order, owned };
  }

  it('only grants to the verified mailbox, once, even across concurrent logins and a delayed refund', async () => {
    const { id, email, order, owned } = purchase();
    expect(await verifiedGuestUid(email)).toBeNull();
    expect(await assembleAndWriteEntitlement(order)).toEqual({ status: 'created' });
    await claimGuestPacks('fake-' + id, { email, emailVerified: false });
    await claimGuestPacks('fake-' + id, { email: 'different@example.invalid', emailVerified: true });
    expect((await owned('fake-' + id).get()).exists).toBe(false);
    const verified = { email: email.toUpperCase(), emailVerified: true };
    await Promise.all([claimGuestPacks(id, verified), claimGuestPacks(id, verified)]);
    await markGuestMagicLinkSent(order);
    expect((await owned(id).get()).get('stripeSessionId')).toBe(order.stripeSessionId);
    expect((await pendingPacks(email).get()).empty).toBe(true);
    expect(await assembleAndWriteEntitlement(order)).toMatchObject({ status: 'exists', guestMagicLinkSent: true });
    expect(await revokeEntitlementForPayment('pi_test')).toBe('revoked');
    expect((await owned(id).get()).exists).toBe(false);
    expect(await assembleAndWriteEntitlement(order)).toEqual({ status: 'refunded' });
  }, 20000);

  it('keeps a conflicting payment for review without locking the account', async () => {
    const { id, email, order, owned } = purchase();
    await assembleAndWriteEntitlement(order);
    await owned(id).set({ stripeSessionId: 'first-order' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await claimGuestPacks(id, { email, emailVerified: true });
      expect(log).toHaveBeenCalledWith('[guest-packs] payment conflict', order.packId, order.stripeSessionId);
      expect((await owned(id).get()).get('stripeSessionId')).toBe('first-order');
      expect((await pendingPacks(email).get()).empty).toBe(false);
    } finally {
      log.mockRestore();
    }
  });

  it('preserves the first order on duplicate payment and cancels a refund before claim', async () => {
    const { id, email, order, owned } = purchase();
    await assembleAndWriteEntitlement(order);
    expect(await assembleAndWriteEntitlement({ ...order, stripeSessionId: 'duplicate-' + id }))
      .toMatchObject({ status: 'exists', existingStripeSessionId: order.stripeSessionId });
    expect(await revokeEntitlementForPayment('pi_test')).toBe('revoked');
    await claimGuestPacks(id, { email, emailVerified: true });
    expect((await owned(id).get()).exists).toBe(false);
    expect((await pendingPacks(email).get()).empty).toBe(true);
  }, 20000);
});

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initializeApp, deleteApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { claimGuestPacks, verifiedGuestUid, pendingPacks } from '@/lib/guest-packs';
import { assembleAndWriteEntitlement, markGuestMagicLinkSent, readCheckoutFulfillment } from '@/lib/stripe-fulfill';
import { revokeEntitlementForPayment } from '@/lib/stripe-revoke';
import { getPack } from '@/lib/stripe-catalog';
import { retrieveVerifiedCheckoutSession } from '@/lib/stripe-session';
import { POST } from '@/app/api/stripe/webhook/route';

const state = vi.hoisted(() => ({
  db: null as Firestore | null, lookup: vi.fn(), list: vi.fn(), retrieve: vi.fn(),
  constructEvent: vi.fn(), refund: vi.fn(), mail: vi.fn(),
}));
vi.mock('@/lib/firebase/admin', () => ({
  getAdminFirestore: () => state.db,
  getAdminAuth: () => ({ getUserByEmail: state.lookup }),
}));
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({
    checkout: { sessions: { list: state.list, retrieve: state.retrieve } },
    webhooks: { constructEvent: state.constructEvent },
    refunds: { create: state.refund },
  }),
}));
vi.mock('@/lib/auth/sendMagicLink', () => ({ sendMagicLinkEmail: state.mail }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }));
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

  it('refunds a second guest session idempotently and keeps the original pack accessible', async () => {
    const { id, email, order, owned } = purchase();
    const pack = getPack(order.packId)!;
    const second = 'cs_second_' + id;
    const session = (sessionId: string) => ({
      id: sessionId, mode: 'payment', currency: 'eur', payment_status: 'paid',
      amount_total: pack.amountCents, payment_intent: 'pi_' + sessionId,
      customer_details: { email },
      metadata: {
        packId: pack.packId, type: pack.type, mode: 'guest',
        checkoutPriceId: pack.stripePriceId, checkoutAmountCents: String(pack.amountCents),
      },
      line_items: {
        has_more: false, data: [{ quantity: 1, price: { id: pack.stripePriceId }, amount_total: pack.amountCents }],
      },
    });
    state.retrieve.mockImplementation(session);
    state.list.mockResolvedValue({ data: [session(second)] });
    state.refund.mockResolvedValue({ id: 're_duplicate' });
    const read = async (sessionId: string) =>
      readCheckoutFulfillment(await retrieveVerifiedCheckoutSession(sessionId));
    const deliver = async (type: string, object: unknown) => {
      state.constructEvent.mockReturnValueOnce({ type, data: { object } });
      const response = await POST(new Request('http://localhost/api/stripe/webhook', {
        method: 'POST', headers: { 'stripe-signature': 'test' }, body: 'test',
      }));
      expect(response.status).toBe(200);
      return (await response.json()).result;
    };

    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_local_fixture');
    try {
      expect(await read(order.stripeSessionId)).toBe('processing');
      await assembleAndWriteEntitlement(order);
      expect(await read(order.stripeSessionId)).toBe('processing');
      await markGuestMagicLinkSent(order);
      expect(await read(order.stripeSessionId)).toBe('fulfilled');
      const completed = () => deliver('checkout.session.completed', session(second));
      expect(await completed()).toBe('duplicate_refunded');
      expect(await read(second)).toBe('processing');
      expect(await completed()).toBe('duplicate_refunded');
      const key = 'duplicate-entitlement-refund:' + second;
      expect(state.refund.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([key, key]);

      const refund = () => deliver('charge.refunded', { refunded: true, payment_intent: 'pi_' + second });
      expect(await refund()).toBe('nothing_to_revoke');
      expect(await refund()).toBe('nothing_to_revoke');
      expect(await completed()).toBe('refunded');
      expect(state.refund).toHaveBeenCalledTimes(2);
      expect(state.mail).not.toHaveBeenCalled();
      expect(await read(second)).toBe('refunded');
      await claimGuestPacks(id, { email, emailVerified: true });
      expect((await owned(id).get()).get('stripeSessionId')).toBe(order.stripeSessionId);
      expect(await read(order.stripeSessionId)).toBe('fulfilled');
    } finally {
      vi.unstubAllEnvs();
    }
  }, 20000);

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

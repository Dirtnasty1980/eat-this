// Takes a pack back when its payment is returned: a full refund or a lost
// dispute. The counterpart of lib/stripe-fulfill.ts.

import { getAdminAuth, getAdminFirestore } from './firebase/admin';
import { pendingPacks } from './guest-packs';
import { getStripe } from './stripe';
import { getPack } from './stripe-catalog';

export type RevocationResult = 'revoked' | 'nothing_to_revoke';

async function uidForGuestEmail(email: string | null | undefined): Promise<string | null> {
  if (!email) return null;
  try {
    return (await getAdminAuth().getUserByEmail(email)).uid;
  } catch (err: unknown) {
    if ((err as { code?: string }).code === 'auth/user-not-found') return null;
    throw err;
  }
}

/**
 * Removes the entitlement that this payment created. Idempotent: a repeated
 * delivery finds nothing left to remove.
 *
 * Only the Checkout session stored on the entitlement may take it back. The
 * webhook refunds a duplicate purchase on its own, and that refund must leave
 * the entitlement of the first, kept purchase alone.
 */
export async function revokeEntitlementForPayment(
  paymentIntent: string
): Promise<RevocationResult> {
  const sessions = await getStripe().checkout.sessions.list({
    payment_intent: paymentIntent,
    limit: 1,
  });
  const session = sessions.data[0];
  const pack = session ? getPack(session.metadata?.packId ?? '') : null;
  if (!session || !pack) return 'nothing_to_revoke';

  const email = session.customer_details?.email;
  const accountUid = session.metadata?.uid?.trim() || (await uidForGuestEmail(email));
  const db = getAdminFirestore();
  const receipt = db.collection('_guestPayments').doc(session.id);
  return db.runTransaction(async (tx) => {
    const payment = await tx.get(receipt);
    const uid = payment.get('uid') ?? accountUid;
    const refs = [];
    if (uid) refs.push(db.collection('users').doc(uid).collection('entitlements').doc(pack.packId));
    if (!session.metadata?.uid && email) refs.push(pendingPacks(email).doc(pack.packId));
    const matches = [];
    for (const ref of refs) {
      const snap = await tx.get(ref);
      if (snap.data()?.stripeSessionId === session.id) matches.push(ref);
    }
    // A late checkout.session.completed must never recreate a refunded sale.
    tx.set(receipt, { refunded: true });
    for (const ref of matches) tx.delete(ref);
    return matches.length ? 'revoked' : 'nothing_to_revoke';
  });
}

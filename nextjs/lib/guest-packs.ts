import 'server-only';
import { createHash } from 'node:crypto';
import { getAdminAuth, getAdminFirestore } from './firebase/admin';
import type { TokenIdentity } from './firebase/entitlements';

// A guest payment belongs to the mailbox, even if somebody registered that
// address first and later changed the address on their Firebase account.
export function pendingPacks(email: string) {
  const key = createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  return getAdminFirestore().collection('_pendingGuestPacks').doc(key).collection('packs');
}

export async function verifiedGuestUid(email: string): Promise<string | null> {
  try {
    const account = await getAdminAuth().getUserByEmail(email);
    if (!account.emailVerified || account.disabled || account.email?.toLowerCase() !== email.toLowerCase()) {
      return null;
    }
    await claimGuestPacks(account.uid, account);
    return account.uid;
  } catch (error) {
    if ((error as { code?: string }).code === 'auth/user-not-found') return null;
    throw error;
  }
}

// Only a verified Firebase identity can supply the address. The transaction
// serializes concurrent tabs, refund processing and webhook retries.
export async function claimGuestPacks(uid: string, identity: TokenIdentity) {
  if (identity.emailVerified !== true || !identity.email) return;
  const db = getAdminFirestore();
  const pending = pendingPacks(identity.email);
  const owned = db.collection('users').doc(uid).collection('entitlements');
  await db.runTransaction(async (tx) => {
    const orders = await tx.get(pending);
    if (orders.empty) return;
    const current = await tx.getAll(...orders.docs.map((order) => owned.doc(order.id)));
    for (const [i, order] of orders.docs.entries()) {
      const dest = current[i];
      const data = order.data();
      if (dest.exists && dest.get('stripeSessionId') !== data.stripeSessionId) {
        // Keep both payment records for reconciliation. A duplicate must
        // neither overwrite the original nor block sign-in or other packs.
        console.error('[guest-packs] payment conflict', order.id, data.stripeSessionId);
        continue;
      }
      if (!dest.exists) tx.create(dest.ref, data);
      tx.delete(order.ref);
      tx.set(db.collection('_guestPayments').doc(data.stripeSessionId), { uid });
    }
  });
}

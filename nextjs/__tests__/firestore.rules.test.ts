import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {deleteDoc, doc, getDoc, setDoc, updateDoc} from 'firebase/firestore';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

const describeRules = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;

describeRules('firestore.rules', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'eat-this-rules-test',
      firestore: {
        rules: await readFile(resolve(process.cwd(), '../firestore.rules'), 'utf8'),
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users/owner/favorites/restaurant-1'), {
        name: 'Restaurant',
        note: '',
      });
    });
  });

  afterAll(async () => {
    await testEnv?.cleanup();
  });

  it('allows only the owner to read a favorite', async () => {
    const ownerRef = doc(
      testEnv.authenticatedContext('owner', {email_verified: true}).firestore(),
      'users/owner/favorites/restaurant-1',
    );
    const otherRef = doc(
      testEnv.authenticatedContext('other', {email_verified: true}).firestore(),
      'users/owner/favorites/restaurant-1',
    );

    await assertSucceeds(getDoc(ownerRef));
    await assertFails(getDoc(otherRef));
  });

  it('denies direct favorite creation and deletion', async () => {
    const db = testEnv.authenticatedContext('owner', {email_verified: true}).firestore();

    await assertFails(
      setDoc(doc(db, 'users/owner/favorites/restaurant-2'), {
        name: 'Another restaurant',
        note: '',
      }),
    );
    await assertFails(deleteDoc(doc(db, 'users/owner/favorites/restaurant-1')));
  });

  it('allows the owner to update only a string note of at most 180 characters', async () => {
    const favoriteRef = doc(
      testEnv.authenticatedContext('owner', {email_verified: true}).firestore(),
      'users/owner/favorites/restaurant-1',
    );

    await assertSucceeds(updateDoc(favoriteRef, {note: 'Sehr gute Dumplings'}));
    await assertSucceeds(updateDoc(favoriteRef, {note: 'x'.repeat(180)}));
    await assertFails(updateDoc(favoriteRef, {note: 'x'.repeat(181)}));
    await assertFails(updateDoc(favoriteRef, {note: 42}));
    await assertFails(updateDoc(favoriteRef, {extra: true}));
    await assertFails(updateDoc(favoriteRef, {name: 'Manipulated', note: 'Nope'}));

    const snapshot = await getDoc(favoriteRef);
    expect(snapshot.data()?.name).toBe('Restaurant');
  });

  it('denies premium Must-Eat reads and writes to every browser identity', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'privateMustEats/m1'), {
        dish: 'server-only',
        imageObjectPath: 'premium/must-eats/m1/hash.webp',
      });
    });

    for (const db of [
      testEnv.unauthenticatedContext().firestore(),
      testEnv.authenticatedContext('owner', {email_verified: true}).firestore(),
    ]) {
      const premiumRef = doc(db, 'privateMustEats/m1');
      await assertFails(getDoc(premiumRef));
      await assertFails(setDoc(premiumRef, {dish: 'overwrite'}));
    }
  });

  /* Kartenfreigaben, Käufe und Einladungs-Boni schreibt nur der Server. Dürfte
     der Browser hier schreiben, könnte sich jedes Konto Karten selbst geben. */
  it.each([
    'users/owner/unlockedMustEats/m1',
    'users/owner/referralBonuses/b1',
    'users/owner/entitlements/all-berlin',
  ])('lets only the owner read %s and nobody write it', async (path) => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), path), {seeded: true});
    });
    const owner = doc(testEnv.authenticatedContext('owner', {email_verified: true}).firestore(), path);
    const other = doc(testEnv.authenticatedContext('other', {email_verified: true}).firestore(), path);

    await assertSucceeds(getDoc(owner));
    await assertFails(getDoc(other));
    await assertFails(getDoc(doc(testEnv.authenticatedContext('owner', {email_verified: false}).firestore(), path)));
    await assertFails(getDoc(doc(testEnv.authenticatedContext('owner').firestore(), path)));
    await assertFails(setDoc(owner, {seeded: false}));
    await assertFails(deleteDoc(owner));
  });

  it.each([
    '_pendingGuestPacks/hash/packs/all-berlin',
    '_guestPayments/cs_test',
    'users/owner/referralStats/inviter',
    '_rateLimits/r1',
    '_newsPreviews/p1',
    'analytics_daily/2026-11-04',
    'analytics_seen/hash',
    'unknownCollection/doc',
  ])('denies %s to every browser identity', async (path) => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), path), {seeded: true});
    });

    for (const db of [
      testEnv.unauthenticatedContext().firestore(),
      testEnv.authenticatedContext('owner', {email_verified: true}).firestore(),
    ]) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), {seeded: false}));
    }
  });

  it('lets everyone read a heart count and nobody write it', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'restaurants/r1'), {heartCount: 3});
    });
    const anon = doc(testEnv.unauthenticatedContext().firestore(), 'restaurants/r1');
    const owner = doc(testEnv.authenticatedContext('owner', {email_verified: true}).firestore(), 'restaurants/r1');

    await assertSucceeds(getDoc(anon));
    await assertFails(setDoc(anon, {heartCount: 99}));
    await assertFails(setDoc(owner, {heartCount: 99}));
  });

  it('denies profile colors and notes to an unverified owner', async () => {
    const db = testEnv.authenticatedContext('owner', {email_verified: false}).firestore();
    await assertFails(setDoc(doc(db, 'users/owner'), {profileColor: 'pink'}));
    await assertFails(updateDoc(doc(db, 'users/owner/favorites/restaurant-1'), {note: 'Test'}));
  });

  it('allows only the owner to choose a profile color from the palette', async () => {
    const owner = doc(testEnv.authenticatedContext('owner', {email_verified: true}).firestore(), 'users/owner');
    const other = doc(testEnv.authenticatedContext('other', {email_verified: true}).firestore(), 'users/owner');
    await assertSucceeds(setDoc(owner, {avatar: 2, onboardedAt: new Date()}));
    for (const profileColor of ['lilac', 'pink', 'yellow', 'orange', 'blue']) {
      await assertSucceeds(updateDoc(owner, {profileColor}));
    }
    await assertFails(updateDoc(owner, {profileColor: '#ffffff'}));
    await assertFails(updateDoc(owner, {profileColor: null}));
    await assertFails(updateDoc(other, {profileColor: 'pink'}));
    expect((await getDoc(owner)).data()?.avatar).toBe(2);
  });

  it('limits profile access to its owner and validates avatar and onboardedAt', async () => {
    const owner = doc(testEnv.authenticatedContext('owner', {email_verified: true}).firestore(), 'users/owner');
    const other = doc(testEnv.authenticatedContext('other', {email_verified: true}).firestore(), 'users/owner');
    const anon = doc(testEnv.unauthenticatedContext().firestore(), 'users/owner');

    await assertSucceeds(setDoc(owner, {avatar: 2}));
    await assertSucceeds(getDoc(owner));
    await assertSucceeds(setDoc(owner, {avatar: null, onboardedAt: new Date()}));
    await assertFails(setDoc(owner, {avatar: 9}));
    await assertFails(setDoc(owner, {onboardedAt: 'gestern'}));
    await assertFails(setDoc(owner, {avatar: 1, isAdmin: true}));
    await assertFails(getDoc(other));
    await assertFails(setDoc(other, {avatar: 1}));
    await assertFails(getDoc(anon));
    await assertFails(setDoc(anon, {avatar: 1}));
  });
});

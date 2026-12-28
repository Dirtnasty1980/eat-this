import { createHash } from 'node:crypto';
import { expect, test, type APIRequestContext } from './test';
import { createAccount, emulatorRoutes, readDocument, requireEmulators, restoreAccount, clientApiKey } from './account-fixture';
import type { MapMustEat } from '../lib/types';

test.beforeEach(({ baseURL }) => requireEmulators(baseURL));

async function emailSignInCode(request: APIRequestContext, email: string, baseURL: string | undefined) {
  // Auth emulator generates a real, single-use mail code without sending mail.
  const sent = await request.post(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${clientApiKey()}`, {
    data: { requestType: 'EMAIL_SIGNIN', email, continueUrl: `${baseURL}/`, canHandleCodeInApp: true },
  });
  expect(sent.ok()).toBe(true);
  const codes = await (await request.get('http://127.0.0.1:9099/emulator/v1/projects/demo-eat-this-quality/oobCodes')).json();
  const code = codes.oobCodes.find((c: { email: string }) => c.email === email);
  expect(code).toBeTruthy();
  return code.oobCode as string;
}

test('unverified password signup cannot collect cards or mint a premium session', async ({ request }) => {
  const account = await createAccount(request, false);
  for (const path of ['starter-pack', 'must-eat-reveal', 'auth/premium-access', 'heart', 'stripe/checkout']) {
    const response = await request.post('/api/' + path, {
      headers: { Authorization: 'Bearer ' + account.idToken },
      data: { mustEatId: 'test', packId: 'all-berlin' },
    });
    expect(response.status(), path).toBe(401);
  }
  expect(await readDocument(request, 'users/' + account.localId + '/entitlements/starter')).toBeNull();
});

test('only a verified mailbox can claim a pending guest purchase and read the full map', async ({ request, baseURL }) => {
  const account = await createAccount(request, false);
  const key = createHash('sha256').update(account.email).digest('hex');
  const pending = '_pendingGuestPacks/' + key + '/packs/all-berlin';
  const session = 'cs_test_' + crypto.randomUUID();
  const seeded = await request.patch('http://127.0.0.1:8089/v1/projects/demo-eat-this-quality/databases/(default)/documents/' + pending, {
    headers: { Authorization: 'Bearer owner' },
    data: { fields: {
      stripeSessionId: { stringValue: session }, type: { stringValue: 'all-berlin' },
      source: { stringValue: 'stripe' }, mustEatIds: { arrayValue: { values: [] } },
    } },
  });
  expect(seeded.ok()).toBe(true);
  const headers = (token: string) => ({ Authorization: 'Bearer ' + token });
  const sync = (token: string) => request.post('/api/auth/premium-access', { headers: headers(token) });
  const fullMap = async (token: string) => (await (await request.get('/api/map-data', { headers: headers(token) })).json()).fullCatalog;
  expect((await sync(account.idToken)).status()).toBe(401);
  expect(await fullMap(account.idToken)).toBe(false);
  expect(await readDocument(request, pending)).not.toBeNull();

  const oobCode = await emailSignInCode(request, account.email, baseURL);
  const signedIn = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=' + clientApiKey(), {
    data: { email: account.email, oobCode },
  });
  expect(signedIn.ok()).toBe(true);
  const { idToken, localId } = await signedIn.json();
  expect((await sync(idToken)).status()).toBe(200);
  expect(await readDocument(request, pending)).toBeNull();
  const owned = await readDocument(request, 'users/' + localId + '/entitlements/all-berlin');
  expect(owned?.stripeSessionId.stringValue).toBe(session);
  expect(await fullMap(idToken)).toBe(true);
  expect(await fullMap(account.idToken)).toBe(false);
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`signed-in heart uses the server transaction and survives reload (${motion})`, async ({ page, context, request }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const account = await createAccount(request);
    await restoreAccount(context, account);
    const data = await (await request.get('/api/map-data')).json();
    const spot = data.restaurants.find((r: { slug: string }) => r.slug === 'engelbecken');
    expect(spot).toBeTruthy();
    const count = async () => Number((await readDocument(request, `restaurants/${spot._id}`))?.heartCount?.integerValue ?? 0);
    const before = await count();
    await page.goto('/map?r=engelbecken');
    await expect(page.locator('#loginBtn')).toHaveText('Profil');
    const heart = page.getByRole('button', { name: /^Spot herzen/ });
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    const added = page.waitForResponse(r => r.url().endsWith('/api/heart') && r.request().method() === 'POST');
    await heart.click();
    expect((await added).status()).toBe(200);
    await expect(page.getByRole('button', { name: /^Herz entfernen/ })).toHaveAttribute('aria-pressed', 'true');
    expect(await readDocument(request, `users/${account.localId}/favorites/${spot._id}`)).not.toBeNull();
    expect(await count()).toBe(before + 1);
    // Repeating the same server action cannot count the account twice.
    const repeated = await request.post('/api/heart', { headers: { Authorization: `Bearer ${account.idToken}` }, data: { restaurantId: spot._id, action: 'add' } });
    expect(repeated.status()).toBe(200);
    expect(await count()).toBe(before + 1);
    await page.reload();
    const remove = page.getByRole('button', { name: /^Herz entfernen/ });
    await expect(remove).toHaveAttribute('aria-pressed', 'true');
    const removed = page.waitForResponse(r => r.url().endsWith('/api/heart') && r.request().method() === 'POST');
    await remove.click();
    expect((await removed).status()).toBe(200);
    await expect(page.getByRole('button', { name: /^Spot herzen/ })).toHaveAttribute('aria-pressed', 'false');
    expect(await readDocument(request, `users/${account.localId}/favorites/${spot._id}`)).toBeNull();
    expect(await count()).toBe(before);
    await page.screenshot({ path: `/tmp/eat-this-account-heart-${test.info().project.name}-${motion}.png` });
  });
}

for (const english of [false, true]) {
  test('explains reveal limits and network failures ' + (english ? 'EN' : 'DE'), async ({ page, context, request }, info) => {
    await page.emulateMedia({ reducedMotion: english ? 'reduce' : 'no-preference' });
    if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 740 });
    const data = await (await request.get('/api/map-data')).json();
    const card = (data.mustEats as MapMustEat[]).find(c => !data.revealedMustEatIds.includes(c._id))!;
    const account = await createAccount(request);
    await restoreAccount(context, account);
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: card.restaurant.lat, longitude: card.restaurant.lng });
    await page.goto((english ? '/en' : '') + '/map?me=' + encodeURIComponent(card._id));
    await expect(page.locator('#loginBtn')).toHaveText(english ? 'Profile' : 'Profil');
    const detail = page.locator('[data-detail-root="must-eat"]');
    const reveal = detail.locator('[data-reveal-ready]');
    await expect(reveal).toBeVisible();

    for (const [reason, de, en] of [
      ['per_minute', 'Warte eine Minute', 'Try again in a minute'],
      ['per_day', '24-Stunden-Limit', '24-hour limit'],
      ['unavailable', 'Aufdecken gerade nicht möglich', 'Reveals are unavailable'],
      ['network', 'Prüf deine Verbindung', 'Check your connection'],
    ]) {
      await page.route('**/api/must-eat-reveal', route => reason === 'network'
        ? route.abort('internetdisconnected')
        : route.fulfill({ status: 429, json: { error: 'rate_limited', reason } }), { times: 1 });
      // With full motion the card continuously moves while in range.
      if (english) await reveal.click();
      else await reveal.press('Enter');
      await expect(detail.getByRole('alert')).toContainText(english ? en : de);
      await expect(reveal).toBeVisible();
      await page.screenshot({ path: `/tmp/et-kartenfeedback-after-${info.project.name}-${english ? 'en' : 'de'}-${reason}.png` });
    }
    expect(await readDocument(request, `users/${account.localId}/unlockedMustEats/${card._id}`)).toBeNull();
  });
}

test('signed-in account reveals a nearby card without a purchase and keeps it after reload', async ({ page, context, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const account = await createAccount(request);
  await restoreAccount(context, account);
  const data = await (await request.get('/api/map-data')).json();
  const card = (data.mustEats as MapMustEat[]).find(c => !data.revealedMustEatIds.includes(c._id))!;
  expect(card).toBeTruthy();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: card.restaurant.lat, longitude: card.restaurant.lng });
  await page.goto(`/map?me=${encodeURIComponent(card._id)}`);
  await expect(page.locator('#loginBtn')).toHaveText('Profil');
  const detail = page.locator('[data-detail-root="must-eat"]');
  const reveal = detail.locator('[data-reveal-ready]');
  await expect(reveal).toBeVisible();
  const response = page.waitForResponse(r => r.url().endsWith('/api/must-eat-reveal'));
  await reveal.click();
  const result = await response;
  expect(result.status()).toBe(200);
  const { mustEat } = await result.json();
  expect(mustEat._id).toBe(card._id);
  await expect(detail.getByText(mustEat.dish, { exact: true }).first()).toBeVisible();
  expect(await readDocument(request, `users/${account.localId}/unlockedMustEats/${card._id}`)).not.toBeNull();
  expect(await readDocument(request, `users/${account.localId}/entitlements/starter`)).toBeNull();
  await page.reload();
  await expect(page.locator('[data-detail-root="must-eat"]').getByText(mustEat.dish, { exact: true }).first()).toBeVisible();
  const image = page.locator('[data-detail-root="must-eat"] img[src*="/api/must-eat-image/"]').first();
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: `/tmp/eat-this-account-reveal-${test.info().project.name}.png` });
});

for (const retry of [false, true]) {
  test(`email-link sign-in grants the promised starter card once${retry ? ' after a 503 and reload' : ''}`, async ({ page, context, request, baseURL }) => {
    await emulatorRoutes(context);
    const data = await (await request.get('/api/map-data')).json();
    const wanted = (data.mustEats as MapMustEat[]).find(c => !data.revealedMustEatIds.includes(c._id))!;
    const email = `starter-${crypto.randomUUID()}@example.invalid`;
    const oobCode = await emailSignInCode(request, email, baseURL);
    await context.addInitScript(email => localStorage.setItem('emailForSignIn', email), email);
    if (retry) {
      await page.route('**/api/starter-pack', route => route.fulfill({ status: 503 }), { times: 1 });
    }
    const waitForPack = () => page.waitForResponse(r => r.url().endsWith('/api/starter-pack') && r.request().method() === 'POST');
    let granted = waitForPack();
    await page.goto(`/?mode=signIn&oobCode=${encodeURIComponent(oobCode)}&apiKey=${clientApiKey()}&starter=${encodeURIComponent(wanted._id)}&e=untrusted@example.invalid`);
    await expect(page.getByRole('dialog').getByText(email, { exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).not.toContainText('untrusted@example.invalid');
    await expect(page).not.toHaveURL(/oobCode=/);
    await page.getByRole('dialog', { name: 'Anmeldung bei Eat This' }).getByRole('button', { name: 'Anmeldung bestätigen', exact: true }).click();
    if (retry) {
      const failed = await granted;
      expect(failed.status()).toBe(503);
      expect(failed.request().postDataJSON()).toEqual({ mustEatId: wanted._id });
      await expect(page).toHaveURL(/\/profile(?:\?|$)/);
      granted = waitForPack();
      await page.reload();
    }
    const grant = await granted;
    expect(grant.status()).toBe(200);
    const pack = await grant.json();
    expect(pack.granted).toBe(true);
    expect(pack.faceUpIds).toHaveLength(20);
    expect(new Set(pack.faceUpIds).size).toBe(20);
    expect(pack.faceUpIds[0]).toBe(wanted._id);
    const accountList = await (await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-eat-this-quality/accounts:lookup', { headers: { Authorization: 'Bearer owner' }, data: { email: [email] } })).json();
    const account = accountList.users.find((u: { email: string }) => u.email === email);
    expect(account).toBeTruthy();
    const stored = await readDocument(request, `users/${account.localId}/entitlements/starter`);
    expect(stored?.mustEatIds?.arrayValue?.values?.map(v => v.stringValue)).toEqual(pack.faceUpIds);
    // Revisit in a fresh tab: no session flag, so the listener really calls the
    // endpoint again, and the entitlement's create guard must reject a re-grant.
    const next = await context.newPage();
    const repeated = next.waitForResponse(r => r.url().endsWith('/api/starter-pack'));
    await next.goto('/restaurant/engelbecken');
    expect((await repeated).status()).toBe(200);
    expect(await (await repeated).json()).toMatchObject({ granted: false, reason: 'already_claimed' });
    await expect(next.locator('#loginBtn')).toHaveText('Profil');
    await next.close();
  });
}

test('Google sign-in from the menu leaves the album scrollable when the starter pack arrives first', async ({ context, page, isMobile, browserName }) => {
  test.skip(!isMobile, 'Phone menu and album gestures');
  await emulatorRoutes(context);
  await page.goto('/about');
  await page.locator('#burgerBtn').click();
  await page.getByRole('dialog', { name: 'Navigation' }).getByRole('button', { name: 'Anmelden', exact: true }).click();

  // Keep the login route mounted while the starter pack loads ahead of the image session.
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/auth/premium-access', async route => {
    if (route.request().method() === 'POST') await pending;
    await route.continue();
  });
  await page.route('**/profile*', async route => {
    await pending;
    await route.continue();
  });
  const tour = page.getByRole('dialog', { name: 'Dein Einstieg in Eat This' });
  try {
    const opening = page.waitForEvent('popup');
    await page.locator('[data-login-panel]').getByRole('button', { name: /Google/ }).click();
    const popup = await opening;
    await popup.waitForLoadState('domcontentloaded');
    await popup.getByRole('button', { name: /Add new account/ }).press('Enter');
    await popup.getByRole('button', { name: /Auto-generate/ }).press('Enter');
    await popup.getByText('Sign in with Google.com', { exact: true }).click();
    await expect(tour.getByText('Später einrichten')).toBeVisible();
    await expect(page.locator('[data-login-panel]')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/profile$/);
  await tour.getByText('Später einrichten').click();
  await tour.getByRole('button', { name: 'Direkt ins Deck' }).click();
  await expect(tour).toHaveCount(0);
  const album = page.getByRole('button', { name: 'Album öffnen' });
  await expect(album).toBeInViewport();
  await expect(page.locator('body')).not.toHaveCSS('overflow-y', 'hidden');
  if (browserName === 'chromium') {
    const client = await context.newCDPSession(page);
    const box = (await album.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 20 * step }] });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.keyboard.press('PageDown');
  }
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
});

test('the profile loads a private starter card through the signed-in browser', async ({ context, page, request }) => {
  const account = await createAccount(request);
  const grant = await request.post('/api/starter-pack', {
    headers: { Authorization: 'Bearer ' + account.idToken },
    data: {},
  });
  expect(grant.ok()).toBe(true);
  const { faceUpIds } = await grant.json();
  expect(faceUpIds.length).toBeGreaterThan(0);
  await restoreAccount(context, account);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Alle Karten' }).click();
  const image = page.locator(`#profile-panel-deck section img[src*="/api/must-eat-image/${encodeURIComponent(faceUpIds[0])}?"]`).first();
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('the cover turns around the spine without moving the cards underneath', async ({ context, page, request, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 375, height: 667 } : { width: 1183, height: 804 });
  await restoreAccount(context, await createAccount(request));
  await page.goto('/profile');
  const cover = page.getByRole('button', { name: 'Album öffnen' });
  await cover.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const box = (await cover.boundingBox())!;
  const y = box.y + box.height * 0.25;
  const scroll = await page.evaluate(() => window.scrollY);
  await page.mouse.move(box.x + box.width * 0.9, y);
  await page.mouse.down();
  const deck = page.locator('#profile-panel-deck');
  const fixedPage = isMobile ? deck : deck.locator('[data-side=right]');
  const positions = () => fixedPage.locator('[data-slots] > button img').evaluateAll(cards =>
    cards.map(card => {
      const { x, y, width, height } = card.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    })
  );
  await page.mouse.move(box.x + box.width * (isMobile ? 0.6 : 0.78), y, { steps: 4 });
  await expect(deck.locator('[data-dragging="true"]')).toBeAttached();
  const during = await positions();
  expect(during.length).toBeGreaterThan(0);
  if (isMobile) {
    // The cover pivots at the page edge. Its reverse only appears after the front has turned away.
    const front = (await deck.locator('[data-fold="front"]').boundingBox())!;
    const paper = (await deck.locator('[data-dragging="true"] section').boundingBox())!;
    expect(Math.abs(front.x - paper.x)).toBeLessThan(1);
    const reverse = deck.locator('[data-dragging="true"] > button');
    await expect(reverse).toHaveCSS('visibility', 'hidden');
    await page.mouse.move(box.x + box.width * 0.02, y, { steps: 6 });
    await expect(reverse).toHaveCSS('visibility', 'visible');
    expect(await positions()).toEqual(during);
  } else {
    // The closed magazine starts centred. Nothing should appear beside it.
    await expect(fixedPage).toHaveCSS('visibility', 'hidden', { timeout: 1500 });
    await page.mouse.move(box.x + box.width * 0.56, y, { steps: 5 });
    await expect(fixedPage).toHaveCSS('visibility', 'visible');
    await expect(fixedPage).toHaveCSS('opacity', '1');
    await expect(fixedPage).toHaveCSS('clip-path', 'none');
    const front = (await deck.locator('[data-side=cover]').boundingBox())!;
    const flat = (await fixedPage.boundingBox())!;
    expect(Math.abs(front.x - flat.x)).toBeLessThan(1);
    expect(front.width).toBeGreaterThanOrEqual(flat.width);
    // Just past the spine, the printed inside of the cover is still foreshortened.
    await page.mouse.move(box.x + box.width * 0.11, y, { steps: 6 });
    const left = deck.locator('[data-side=left]');
    const raised = (await left.boundingBox())!;
    expect(raised.width).toBeGreaterThan(0);
    expect(raised.width).toBeLessThan(flat.width * 0.95);
    expect(raised.height).toBeGreaterThan(flat.height);
    expect(Math.abs(raised.x + raised.width - flat.x)).toBeLessThan(1);
    expect(await positions()).toEqual(during);
  }
  await page.mouse.up();
  await expect(deck.locator('[data-open="true"][data-cover="false"]')).toBeAttached();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  expect(await positions()).toEqual(during);
  if (isMobile) {
    const paper = (await deck.locator('[data-open="true"] section').boundingBox())!;
    const edge = (await deck.getByRole('button', { name: 'Zurückblättern' }).boundingBox())!;
    expect(Math.abs(paper.x + paper.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(1);
    expect(edge.width).toBeLessThan(paper.width / 10);
  }
});

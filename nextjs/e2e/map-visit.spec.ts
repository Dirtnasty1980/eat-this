import { test, expect } from './test';

test('the list and detail show the same opening time just before lunch', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 690 });
  await page.clock.setFixedTime(new Date('2026-12-17T11:45:00+01:00'));
  await page.goto('/map?q=Gazzo');
  const row = page.locator('[data-list-slug=gazzo]');
  const label = row.locator('.et-label-closed');
  await expect(label).toHaveText('Geschlossen · Öffnet 12:00');
  expect(await label.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const badge = (await label.boundingBox())!;
  const heart = (await row.locator('[data-list-heart]').boundingBox())!;
  expect(badge.x + badge.width).toBeLessThan(heart.x);
  await row.getByRole('button').first().click();
  await expect(page.locator('[data-detail-root=restaurant] [data-spot-status]'))
    .toHaveText('Geschlossen · Öffnet 12:00');
});

test('planned Berlin opening survives reload and clearing keeps the search', async ({ page }) => {
  await page.goto('/map?q=Pizza');
  const picker = page.locator('[data-open-filter] button[value=open]');
  await expect(page.locator('[data-open-filter] button')).toHaveCount(1);
  await picker.click();
  const dialog = page.locator('[data-filter-grid=open]');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Alle' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByText('Morgen').click();
  const time = dialog.getByLabel('Berliner Zeit');
  const idleBackground = await time.evaluate(el => getComputedStyle(el).backgroundColor);
  await time.focus();
  await expect(time).toHaveCSS('outline-style', 'none');
  await expect(time).not.toHaveCSS('background-color', idleBackground);
  await time.fill('19:30');
  await dialog.getByText('Spots anzeigen').click();
  await expect.poll(() => new URL(page.url()).searchParams.get('open')).toMatch(/T19:30$/);
  await expect(picker).toHaveText('Morgen 19:30');
  await expect(picker.locator('br')).toHaveCount(0);
  await expect(page.locator('[data-list-row]').first()).toContainText('Geöffnet um 19:30');
  const response = await page.reload();
  expect(await response!.text()).toContain('Morgen 19:30');
  await expect(picker).toContainText('19:30');
  await picker.click();
  await expect(dialog.getByLabel('Berliner Zeit')).toHaveValue('19:30');
  await dialog.getByRole('button', { name: 'Filter schließen' }).click();
  await expect(dialog).toBeHidden();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Filter zurücksetzen: Geöffnet' }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('open')).toBe(false);
  await expect(page.getByRole('searchbox')).toHaveValue('Pizza');
  await picker.click();
  await dialog.getByText('Jetzt geöffnet').click();
  await expect.poll(() => new URL(page.url()).searchParams.get('open')).toBe('1');
});

test('spot share stays put while contacts load and shares only the localized destination', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (value: string) => { document.body.dataset.copied = value; }
    } });
  });
  const held = Promise.withResolvers<void>();
  await page.route('**/api/restaurant-detail/gazzo', async route => { await held.promise; await route.continue(); });
  const response = await page.goto('/en/map?q=Pizza&price=20&r=gazzo', { waitUntil: 'domcontentloaded' });
  expect(await response!.text()).toContain('data-spot-status=""');
  const detail = page.locator('[data-detail-root=restaurant]');
  const share = detail.getByRole('button', { name: 'Share', exact: true });
  await expect(share).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const before = (await share.boundingBox())!;
  const hero = detail.locator('[data-detail-hero] img').first();
  const photo = (await hero.boundingBox())!;
  held.resolve();
  await expect(detail.getByRole('link', { name: 'Menu', exact: true })).toBeVisible();
  const after = (await share.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  const loaded = (await hero.boundingBox())!;
  expect(loaded.width).toBeCloseTo(photo.width, 0);
  expect(loaded.height).toBeCloseTo(photo.height, 0);
  await share.click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', new URL('/en/map?r=gazzo', page.url()).href);
  expect(new URL(page.url()).searchParams.get('q')).toBe('Pizza');
});

test('related spots return to the original spot with browser back and the detail button', async ({ page }) => {
  await page.goto('/map?q=Pizza&r=gazzo');
  const related = page.locator('[data-related-spots] a');
  await expect(related).toHaveCount(3);
  const names = await related.locator('strong').allTextContents();
  expect(new Set(names).size).toBe(3);
  expect(names).not.toContain('Gazzo');
  const title = page.locator('[data-detail-hero] h2');
  for (const browser of [true, false]) {
    await related.first().click();
    await expect(title).toHaveText(names[0]);
    if (browser) await page.goBack();
    else await page.getByRole('button', { name: 'Zurück zu Gazzo' }).click();
    await expect(title).toHaveText('Gazzo');
    await expect.poll(() => new URL(page.url()).searchParams.get('r')).toBe('gazzo');
    expect(new URL(page.url()).searchParams.get('q')).toBe('Pizza');
  }
});

test('the opening picker accepts a tap before the controller loads on an unfiltered map', async ({ page }) => {
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/map-controller*.js*', async route => {
    await held.promise;
    await route.continue();
  });
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(
      entry => entry.name.includes('/map-input.js')
    ));
    await page.locator('button[value=open]').click();
  } finally {
    held.resolve();
  }
  await expect(page.locator('[data-filter-grid=open]')).toBeVisible();
});

test('opening counts respect the query and planned visits show the actual shift', async ({ page }) => {
  await page.goto('/map?q=Gazzo');
  await page.locator('button[value=open]').click();
  const dialog = page.locator('[data-filter-grid=open]');
  await expect(dialog.locator('[data-option-count]')).toHaveCount(2);
  await expect(dialog.locator('[data-option-count]').first()).toHaveText('1');
  await dialog.getByText('Morgen').click();
  await dialog.getByLabel('Berliner Zeit').fill('15:00');
  await dialog.getByText('Spots anzeigen').click();
  await page.locator('[data-list-slug=gazzo] button').first().click();
  const detail = page.locator('[data-detail-root=restaurant]');
  await expect(detail.locator('[data-planned-hours]')).toContainText('Morgen 15:00');
  await expect(detail.locator('[data-planned-hours]')).toHaveText(/\d\d:\d\d – \d\d:\d\d|Geschlossen/);
  await expect(detail.locator('[data-spot-status]')).toBeVisible();
  await expect(detail.locator('[data-related-mismatch]')).toHaveCount(3);
});

test('planned empty results remove only the time and keep the query and district', async ({ page }) => {
  await page.goto('/map?q=Gazzo&bezirk=neukoelln');
  await page.locator('button[value=open]').click();
  const dialog = page.locator('[data-filter-grid=open]');
  await dialog.getByText('Morgen').click();
  await dialog.getByLabel('Berliner Zeit').fill('05:30');
  await dialog.getByText('Spots anzeigen').click();
  const recovery = page.locator('[data-recovery]');
  await expect(recovery.getByRole('heading')).toHaveText('Kein Treffer für morgen um 05:30 Uhr');
  await recovery.getByRole('button', { name: '1 Treffer ohne Zeitfilter' }).click();
  await expect(page.locator('[data-list-slug=gazzo]')).not.toHaveAttribute('data-recommendation');
  await expect.poll(() => new URL(page.url()).searchParams.has('open')).toBe(false);
  const params = new URL(page.url()).searchParams;
  expect(params.get('q')).toBe('Gazzo');
  expect(params.get('bezirk')).toBe('neukoelln');
});

test('nearby times wait for a tap and preserve the original search', async ({ page }) => {
  // Regular Thursday service begins at noon. Holidays have separate hours.
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00Z'));
  await page.goto('/map?q=Gazzo');
  await page.locator('button[value=open]').click();
  const dialog = page.locator('[data-filter-grid=open]');
  await dialog.getByText('Morgen').click();
  await dialog.getByLabel('Berliner Zeit').fill('11:45');
  await dialog.getByText('Spots anzeigen').click();
  const time = page.locator('[data-visit-alternative]').first();
  await expect(time).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get('open')).toMatch(/T11:45$/);
  const target = await time.getAttribute('data-visit-alternative');
  await time.click();
  await expect.poll(() => new URL(page.url()).searchParams.get('open')).toBe(target);
  expect(new URL(page.url()).searchParams.get('q')).toBe('Gazzo');
  await expect(page.locator('[data-list-slug=gazzo]')).not.toHaveAttribute('data-recommendation');
  await expect(time).toHaveCount(0);
});

test('magazine round trip preserves the list behind the spot', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/map?bezirk=steglitz');
  const port = page.locator('[data-sheet-content]');
  const row = page.locator('[data-list-slug=crapulix] button').first();
  const depth = () => port.evaluate((el, phone) => phone ? window.scrollY : el.scrollTop, isMobile);
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await port.evaluate((el, phone) => (phone ? window : el).scrollTo({ top: 460, behavior: 'instant' }), isMobile);
  await expect.poll(depth).toBeCloseTo(460, -1);
  await row.evaluate(button => (button as HTMLButtonElement).click());
  const cover = page.locator('[data-detail-root=restaurant] [data-magazine-cover]').first();
  await expect(cover).toBeVisible();
  await cover.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await cover.click();
  await expect(page).toHaveURL(/\/news\//);
  await expect(page.locator('h1').first()).toBeVisible();
  await page.goBack();
  await expect(cover).toBeVisible();
  await page.locator('[data-map-back][aria-label="Details schließen und zurück zur Liste"]').click();
  await expect(row).toBeVisible();
  expect(new URL(page.url()).searchParams.get('bezirk')).toBe('steglitz');
  await expect.poll(depth).toBeCloseTo(460, -1);
});

test('reload starts at the manually chosen scale before the interactive map loads', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Wheel zoom on the desktop overview');
  await page.goto('/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await page.mouse.move(350, 240);
  await page.mouse.wheel(0, -500);
  await expect(page.locator('[data-area-action=search]')).toBeVisible();
  await page.addInitScript(() => {
    const sample = () => {
      const plane = document.querySelector('[data-opening-plane]');
      const width = plane?.getBoundingClientRect().width;
      if (!width) return requestAnimationFrame(sample);
      document.documentElement.dataset.firstScale = String(width);
    };
    requestAnimationFrame(sample);
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  const { zoom, width } = await page.evaluate(() => ({
    zoom: JSON.parse(sessionStorage.getItem('eat-this:map:1:/map')!).camera.zoom,
    width: Number(document.documentElement.dataset.firstScale),
  }));
  expect(width).toBeCloseTo(2560 * 2 ** (zoom - 12), -1);
  const tiles = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(r => r.name.includes('/basemap/overview/')).length);
  expect(tiles).toBeLessThan(50);
});

test('Common serves pizza in the evening shift and stays in the daytime café results', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00Z'));
  await page.goto('/map?q=Common');
  const row = page.locator('[data-list-slug="common"]');
  await expect(row).toContainText('Café offen · Pizza abends');
  await page.locator('[data-open-filter] button[value=open]').click();
  await page.locator('[data-filter-grid=open]').getByText('Jetzt geöffnet').click();
  await expect(row).toBeVisible();
  const search = page.getByRole('searchbox');
  await search.fill('Pizza Neukölln');
  await search.press('Enter');
  await expect(search).toHaveValue('Pizza Neukölln');
  await expect(page.locator('[data-list-slug="gorilla-baeckerei-neukoelln"]')).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-16T18:00:00Z'));
  await page.reload();
  await expect(row).toContainText('Pizzafenster offen');
});

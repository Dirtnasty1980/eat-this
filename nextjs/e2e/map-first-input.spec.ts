import { expect, test } from './test';

test('a pan held through direct street startup retains the moved camera', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 390, height: 844 });
  const streets = Promise.withResolvers<void>();
  await page.route('**/basemap/style*.json*', async route => {
    await streets.promise;
    await route.continue();
  });
  const plane = page.locator('[data-opening-plane]');
  const pin = plane.locator('[data-opening-pin]:visible').first();
  let name = '';
  let x = 0;
  try {
    await page.goto('/map', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[inert] .maplibregl-canvas')).toBeAttached();
    const start = (await plane.boundingBox())!.x;
    name = (await pin.getAttribute('aria-label'))!;
    await page.mouse.move(72, 275);
    await page.mouse.down();
    await page.mouse.move(154, 275, { steps: 4 });
    expect((await plane.boundingBox())!.x - start).toBeCloseTo(82, 0);
    x = await pin.evaluate(el => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2);
    streets.resolve();
    await expect(page.locator('.maplibregl-marker [data-spot-pin]').first()).toBeAttached();
    await expect(plane).toBeVisible();
  } finally {
    streets.resolve();
    await page.mouse.up();
  }
  await expect(page.locator('[data-opening-map], [data-overview-map], [inert] .maplibregl-canvas')).toHaveCount(0);
  const marker = page.locator('.maplibregl-marker [data-spot-pin]').and(page.getByRole('button', { name, exact: true }));
  await expect.poll(() => marker.first().evaluate((el, x) => {
    const rect = el.getBoundingClientRect();
    return Math.abs(rect.left + rect.width / 2 - x);
  }, x)).toBeLessThan(5);
});

test('phone accepts a pan and a category tap before the controller and keeps both', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone sheet');
  await page.setViewportSize({ width: 390, height: 844 });
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  const picker = page.locator('[data-filter-grid="category"]:visible');
  const plane = page.locator('[data-opening-plane]');
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', line => {
    if (/hydration|react error #418/i.test(line.text())) errors.push(line.text());
  });
  let pinName = '';
  let x = 0;
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(plane).toBeVisible();
    await expect(plane).toHaveAttribute('data-input-ready', '');
    const pin = page.locator('[data-opening-pin]:visible').first();
    pinName = (await pin.getAttribute('aria-label'))!;
    const start = (await plane.boundingBox())!.x;
    await page.mouse.move(72, 275);
    await page.mouse.down();
    await page.mouse.move(154, 275, { steps: 4 });
    await page.mouse.up();
    expect((await plane.boundingBox())!.x - start).toBeCloseTo(82, 0);
    x = await pin.evaluate(el => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2);
    await page.locator('[data-filter-chip-row] button[value="category"]').tap();
    await expect(picker).toBeVisible({ timeout: 2000 });
  } finally {
    held.resolve();
  }
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(picker).toHaveCount(1);
  const marker = page.locator('[data-spot-pin]').and(page.getByRole('button', { name: pinName, exact: true }));
  await picker.getByRole('button').first().click();
  await expect.poll(async () => marker.first().evaluate((el, x) => {
    const rect = el.getBoundingClientRect();
    return Math.abs(rect.left + rect.width / 2 - x);
  }, x)).toBeLessThan(5);
  expect(errors).toEqual([]);
});

test('early zoom and Must Eats selection work with the main scripts still pending', async ({ page }) => {
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  const chip = page.locator('[data-filter-chip-row] button[value="category"]');
  const plane = page.locator('[data-opening-plane]');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(plane).toHaveAttribute('data-input-ready', '');
    const size = (await plane.boundingBox())!.width;
    await page.mouse.move(110, 228);
    await page.mouse.wheel(0, -180);
    await expect.poll(async () => (await plane.boundingBox())!.width).toBeGreaterThan(size * 1.1);
    await chip.click();
    await page.locator('[data-filter-grid="category"] [data-option="must-eats"]').click();
    const district = page.locator('[data-filter-chip-row] button[value="bezirk"]');
    await district.click();
    await expect(district).toHaveAttribute('aria-expanded', 'true');
    const allDistricts = page.locator('[data-filter-grid="bezirk"] [data-option=""]');
    const count = await allDistricts.locator('span').last().textContent();
    expect(Number(count)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(district).toHaveAttribute('aria-expanded', 'false');
    const pins = plane.locator('[data-opening-pin]:visible');
    await expect(pins.first()).toHaveAttribute('href', /[?&]r=/);
    expect(await pins.evaluateAll(links => links.every(link =>
      link.classList.contains(link.closest<HTMLElement>('[data-opening-plane]')!.dataset.mustClass!)
    ))).toBe(true);
  } finally {
    held.resolve();
  }
  await expect(chip).toHaveAccessibleName(/Must Eats/i);
  await expect(page).toHaveURL(/cat=must-eats/);
});

test('the first controls work while the document is still streaming', async ({ page }) => {
  const tail = Promise.withResolvers<void>();
  // Execute the real input script before the map markup arrives. Hold the
  // parser at the end of the body, like a slow final server response chunk.
  await page.route('**/map', async route => {
    const response = await route.fetch();
    const html = await response.text();
    const script = html.match(/<script [^>]*src="(\/map-input\.js[^"]*)"[^>]*><\/script>/);
    if (!script) throw new Error('Missing opening map script');
    const body = html.replace(script[0], '')
      .replace(/<body[^>]*>/, tag => tag + `<script src="${script[1]}"></script>`)
      .replace('</body>', '<script src="/slow-end.js"></script></body>');
    await route.fulfill({ response, body });
  });
  await page.route('**/slow-end.js', async route => {
    await tail.promise;
    await route.fulfill({ body: '', contentType: 'text/javascript' });
  });
  await page.route('**/_next/static/chunks/**', async route => {
    await tail.promise;
    await route.continue();
  });
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    const chip = page.locator('[data-filter-chip-row] button[value="category"]');
    await expect(chip).toBeVisible();
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '', { timeout: 3000 });
    await chip.click();
    await expect(page.locator('[data-filter-grid="category"]')).toBeVisible();
    expect(await page.evaluate(() => document.readyState)).toBe('loading');
    await page.locator('[data-filter-grid="category"] [data-option="must-eats"]').click();
    const list = page.locator('[data-sheet-content]');
    await list.evaluate(el => {
      const row = document.createElement('form');
      row.dataset.listSlug = 'unmatched-streamed-row';
      el.appendChild(row);
    });
    const lateRow = list.locator('[data-list-slug="unmatched-streamed-row"]');
    await expect(lateRow).toHaveJSProperty('hidden', true);
    await lateRow.evaluate(el => el.remove());
  } finally {
    tail.resolve();
  }
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.locator('[data-filter-chip-row] button[value="category"]')).toHaveAccessibleName(/Must Eats/i);
});

test('the map stays usable while its controller is still downloading', async ({ page }) => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/map-controller*.js*', async route => {
    started.resolve();
    await release.promise;
    await route.continue();
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await started.promise;
    await expect(page.locator('[data-opening-plane]')).toBeVisible();
    // The main runtime must be running before the tap. Otherwise this
    // would only exercise the initial HTML, not the handoff in progress.
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(
      entry => entry.name.includes('/chunks/main-app-')
    ));
    const trigger = page.locator('[data-map-burger]:visible, #burgerBtn:visible').first();
    await trigger.click();

    const menu = page.getByRole('dialog', { name: 'Navigation' });
    await menu.getByRole('button', { name: 'Dunkel' }).click();
    await expect(page.locator('[data-opening-plane]')).toBeAttached();
  } finally {
    release.resolve();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeHidden();
  await expect(page.locator('[data-spot-pin]:not([inert] *)').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('server map', () => {
  test.use({ javaScriptEnabled: false });
  test('the opening map and list are readable without scripts', async ({ page }) => {
    await page.goto('/map');
    await expect(page.locator('[data-phone-artwork]:visible, [data-tile="4400-2687.webp"]:visible')).toBeVisible();
    await expect(page.locator('[data-list-row]').first()).toBeVisible();
  });
});

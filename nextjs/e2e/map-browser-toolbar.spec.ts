import { expect, test, type Page } from './test';

async function geometry(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    return {
      canvas: box('[data-live-map-layer]'),
      marker: box(document.querySelector('[data-spot-pin][aria-pressed=true]') ? '[data-spot-pin][aria-pressed=true]' : '[data-spot-pin]'),
      menu: box('[data-map-burger]'),
      scrollY: window.scrollY,
    };
  });
}

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`phone map stays anchored through browser-toolbar height changes (${reducedMotion})`, async ({ page }, info) => {
    test.skip(info.project.name === 'desktop', 'Phone browser chrome.');
    await page.emulateMedia({ reducedMotion });
    // Emulated viewports report themselves as the screen. A phone's screen
    // keeps its full size while the browser toolbar shows and hides.
    await page.addInitScript(() => {
      const portrait = () => window.innerHeight >= window.innerWidth;
      Object.defineProperty(window.screen, 'width', { get: () => (portrait() ? 390 : 844) });
      Object.defineProperty(window.screen, 'height', { get: () => (portrait() ? 844 : 390) });
    });
    await page.setViewportSize({ width: 390, height: 760 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addLocatorHandler(page.getByRole('button', { name: 'Später', exact: true }), async () => {
      await page.getByRole('button', { name: 'Später', exact: true }).click();
    });
    await page.goto('/map');
    await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 700, behavior: 'instant' }));
    await page.waitForTimeout(500);
    const initial = await geometry(page);
    // Some embedded browsers resize even lvh with their toolbar. Keep width
    // and scroll position constant while driving that same layout change.
    for (const height of [844, 760, 844, 760]) {
      await page.setViewportSize({ width: 390, height });
      await page.waitForTimeout(250);
      const current = await geometry(page);
      expect(current.canvas).toEqual(initial.canvas);
      expect(current.marker).toEqual(initial.marker);
      expect(current.menu).toEqual(initial.menu);
      expect(current.scrollY).toBe(initial.scrollY);
      expect(current.canvas.y + current.canvas.height).toBeGreaterThanOrEqual(height);
    }
    // A real width change must still resize the map, including rotation back.
    await page.setViewportSize({ width: 844, height: 390 });
    // Fractional device pixel ratios leave a sub-pixel remainder.
    await expect.poll(async () => Math.round((await geometry(page)).canvas.height)).toBe(390);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => Math.round((await geometry(page)).canvas.width)).toBe(390);
    await page.waitForTimeout(250);
    const rotated = await geometry(page);
    await page.setViewportSize({ width: 390, height: 760 });
    await page.waitForTimeout(250);
    const afterRotation = (await geometry(page)).canvas;
    expect(afterRotation.x).toBe(rotated.canvas.x);
    expect(afterRotation.y).toBe(rotated.canvas.y);
    expect(afterRotation.width).toBe(rotated.canvas.width);
    // WebKit can round the full-height area plus its 1px top overlap on either frame.
    expect(Math.abs(afterRotation.height - rotated.canvas.height)).toBeLessThanOrEqual(1);
    const search = page.locator('[data-map-body]').getByRole('search').locator('label');
    await expect(search).toBeVisible();
    await search.click();
    const input = page.getByRole('searchbox');
    await expect(input).toBeFocused();
    const beforeKeyboard = await geometry(page);
    await page.setViewportSize({ width: 390, height: 500 });
    await expect(input).toBeInViewport();
    await page.waitForTimeout(250);
    expect((await geometry(page)).canvas).toEqual(beforeKeyboard.canvas);
    await input.press('Enter');
    await page.setViewportSize({ width: 390, height: 760 });
    const row = page.locator('[data-list-row]').first();
    await row.getByRole('button').first().click();
    await expect(page.locator('[data-detail-root="restaurant"]')).toBeVisible();
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
    await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toBeVisible();
    // Allow the detail flight and its selected-pin animation to settle.
    await page.waitForTimeout(800);
    const detail = await geometry(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    expect((await geometry(page)).canvas).toEqual(detail.canvas);
    expect((await geometry(page)).marker).toEqual(detail.marker);
    await page.goBack();
    await expect(page.locator('[data-detail-root="restaurant"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('desktop map follows height changes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop browser resize.');
  await page.goto('/map');
  await expect(page.locator('[data-live-map-layer]')).toBeVisible();
  for (const width of [1440, 390]) {
    for (const height of [760, 900]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.locator('[data-live-map-layer]').evaluate(canvas => canvas.getBoundingClientRect().height))
        .toBe(height + (width < 768 ? 1 : 0));
    }
  }
});

async function holdScripts(page: Page) {
  let release!: () => void;
  const scripts = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/chunks/**', async route => {
    await scripts;
    await route.continue();
  });
  return release;
}

for (const locale of ['de', 'en']) {
  test(`first tap and typed search survive delayed map hydration (${locale})`, async ({ page }, info) => {
    test.skip(info.project.name === 'desktop', 'Touch input before hydration.');
    const release = await holdScripts(page);
    const field = page.locator('input[name="map-search"]');
    try {
      await page.goto(locale === 'de' ? '/map' : '/en/map', { waitUntil: 'commit' });
      await page.getByRole('search').locator('svg').first().tap();
      await expect(field).toBeFocused({ timeout: 2000 });
      await expect(field).toBeVisible();
      await page.keyboard.type('Gazzo');
      await expect(field).toHaveValue('Gazzo');
    } finally {
      release();
    }
    const result = page.locator('[data-map-search-suggestions]').getByText('Gazzo', { exact: true });
    await expect(result).toBeVisible();
    await expect(field).toHaveValue('Gazzo');
    await expect(field).toBeFocused();
    await result.tap();
    await expect(page.locator('[data-detail-root="restaurant"]')).toContainText('Gazzo');
  });
}

test('early Enter applies the map filter without navigation', async ({ page }) => {
  const release = await holdScripts(page);
  const documents: string[] = [];
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url());
  });
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await page.getByRole('search').locator('svg').first().click();
    await page.keyboard.type('Gazzo');
    await page.keyboard.press('Enter');
  } finally {
    release();
  }
  await expect(page.locator('[data-list-row]')).toHaveCount(1, { timeout: 8000 });
  await expect(page.locator('[data-list-row]')).toContainText('Gazzo');
  await expect(page).toHaveURL(/\/map\?q=Gazzo$/);
  expect(documents).toHaveLength(1);
  await expect(page.locator('input[name="map-search"]')).not.toBeFocused();
});

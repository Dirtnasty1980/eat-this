import { expect, requestPhoneOverview, test } from './test';

for (const english of [false, true]) {
  test(`map markers follow camera movement (${english ? 'EN' : 'DE'})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    // Keep the overview interactive until its keyboard movement has been checked.
    const streets = Promise.withResolvers<void>();
    if (isMobile) await page.route('**/basemap/style*.json*', async route => {
      await streets.promise;
      await route.continue();
    });
    await page.goto(`${english ? '/en' : ''}/map`, { waitUntil: 'domcontentloaded' });
    if (isMobile) await requestPhoneOverview(page);
    const canvas = page.locator('[data-overview-map]');
    const marker = page.locator('[data-spot-pin]').first();
    await expect(canvas).toBeVisible();
    await expect(marker).toBeVisible();
    // Public DOM and keyboard interaction catch wrapper regressions without
    // depending on MapLibre's private camera/transform implementation.
    const position = () => marker.evaluate(element => element.getBoundingClientRect().x);
    const before = await position();
    await canvas.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => Math.abs(await position() - before)).toBeGreaterThan(20);
    streets.resolve();
    if (isMobile) await expect(page.locator('.maplibregl-canvas')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

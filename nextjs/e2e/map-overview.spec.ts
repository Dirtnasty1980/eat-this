import { expect, test } from './test';

test('shows local Berlin tiles and keeps the same interactive canvas when zooming into vector streets', async ({ page }) => {
  const overview: string[] = [];
  const vectors: string[] = [];
  page.on('response', response => {
    if (!response.ok()) return;
    if (/\/basemap\/overview\/light\/\d+-\d+\.webp$/.test(response.url())) overview.push(response.url());
  });
  page.on('request', request => {
    if (request.url() === 'https://tiles.openfreemap.org/planet') vectors.push(request.url());
  });
  await page.goto('/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  expect(overview.length).toBeGreaterThan(0);
  expect(vectors).toHaveLength(0);
  const canvas = page.locator('.maplibregl-canvas');
  const opening = await canvas.elementHandle();
  await canvas.focus();
  await page.keyboard.press('Equal');
  await expect.poll(() => vectors.length).toBeGreaterThan(0);
  expect(await opening?.evaluate(element => element.isConnected)).toBe(true);
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
});

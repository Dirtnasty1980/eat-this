import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './test';

test('retries the selected spot in place and returns to its filtered row', async ({ page }) => {
  await page.goto('/map?q=Onigiri');
  const overview = page.locator('[data-overview-map]');
  await expect(overview).toBeVisible();
  const row = page.locator('[data-list-row]').filter({ hasText: 'OKA Onigiri' });
  await expect(row).toBeVisible();
  const chunks = '**/_next/static/chunks/**';
  await page.route(chunks, route => route.abort('internetdisconnected'));
  await row.getByRole('button').first().press('Enter');
  const retry = page.getByRole('button', { name: 'Spotdetails erneut laden' });
  await expect(retry).toBeVisible();
  // A filter can already have promoted the working overview to vector streets.
  await expect(page.locator('[data-overview-map], .maplibregl-map').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'OKA Onigiri', exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('q')).toBe('Onigiri');
  await page.unroute(chunks);
  await retry.click();
  const detail = page.locator('[data-detail-root=restaurant]');
  await expect(detail.getByRole('heading', { name: 'OKA Onigiri', exact: true })).toBeVisible();
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toHaveAttribute('aria-label', 'OKA Onigiri');
  await detail.locator('[data-detail-hero]').getByRole('button', { name: 'Liste', exact: true }).click();
  await expect(row).toBeInViewport();
  expect(new URL(page.url()).searchParams.get('q')).toBe('Onigiri');
});

test('recovers the detail and streets with one retry after a completely offline pin tap', async ({ page, context, isMobile }) => {
  await page.goto('/map');
  const pin = page.locator('[data-overview-map] [data-spot-pin][aria-label="OKA Onigiri"]');
  await expect(pin).toBeVisible();
  await context.setOffline(true);
  await pin.press('Enter');
  const retry = page.getByRole('button', { name: 'Spotdetails erneut laden' });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('button', { name: 'Karte neu laden' })).toBeVisible();
  await context.setOffline(false);
  await retry.click();
  await expect(page.locator('[data-detail-root=restaurant] h2')).toHaveText('OKA Onigiri');
  await expect(page.locator('.maplibregl-canvas')).toHaveCSS('position', 'absolute');
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/_next/static/css/"]')]
      .every(link => link.sheet !== null))).toBe(true);
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toHaveAttribute('aria-label', 'OKA Onigiri');
  if (isMobile) {
    await expect.poll(() => page.evaluate(() => {
      const pin = document.querySelector('.maplibregl-marker [aria-pressed=true]');
      const sheet = document.querySelector('[data-map-sheet]');
      if (!pin || !sheet) return Infinity;
      return Math.abs(pin.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top * 0.6);
    })).toBeLessThan(18);
  }
});

test('reloads a failed stylesheet without reopening the spot', async ({ page }) => {
  await page.goto('/map');
  const pin = page.locator('[data-overview-map] [data-spot-pin][aria-label="OKA Onigiri"]');
  await expect(pin).toBeVisible();
  const css = '**/_next/static/css/**';
  await page.route(css, route => route.abort());
  await pin.press('Enter');
  const retry = page.getByRole('button', { name: 'Karte neu laden' });
  await expect(retry).toBeVisible();
  await page.unroute(css);
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(page.locator('[data-detail-root=restaurant] h2')).toHaveText('OKA Onigiri');
  await expect(page.locator('.maplibregl-canvas')).toHaveCSS('position', 'absolute');
});

test('retries the vector source while keeping the open spot', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/planet**', route => route.abort());
  await page.goto('/map?r=oka-onigiri');
  const retry = page.getByRole('button', { name: 'Karte neu laden' });
  await expect(retry).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('status').filter({ has: retry })).toContainText('Straßendetails nicht verfügbar.');
  await expect(page.locator('[data-detail-root] h2')).toHaveText('OKA Onigiri');
  await page.unroute('https://tiles.openfreemap.org/planet**');
  const streets = page.waitForResponse(response => response.url().includes('/planet/') && response.ok());
  await retry.click();
  await streets;
  await expect(retry).toHaveCount(0);
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toHaveAttribute('aria-label', 'OKA Onigiri');
});

for (const english of [false, true]) {
  test('search suggestions support keyboard navigation ' + (english ? 'EN' : 'DE'), async ({ page }) => {
    await page.emulateMedia({ reducedMotion: english ? 'reduce' : 'no-preference' });
    if (test.info().project.name === 'mobile') await page.setViewportSize({ width: 360, height: 740 });
    await page.goto((english ? '/en' : '') + '/map');
    await page.getByRole('search').locator('label').click();
    const input = page.getByRole('searchbox');
    await input.fill('Piz');
    const sheet = page.locator('[data-map-search-suggestions]');
    const choices = sheet.getByRole('button');
    await expect(choices.first()).toBeVisible();
    const scan = await new AxeBuilder({ page }).include('[data-map-search-suggestions]').withRules(['nested-interactive']).analyze();
    expect(scan.violations).toEqual([]);
    await input.press('ArrowDown');
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(choices.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(input).toBeFocused();
    await expect(sheet).toHaveCount(0);
    await input.fill('Pizz');
    await input.press('ArrowUp');
    await expect(choices.last()).toBeFocused();
    // Tab can leave the suggestions using the browser's native focus order.
    await page.keyboard.press('Tab');
    await expect(sheet).toHaveCount(0);
    await input.fill('AERA');
    await expect(choices.first()).toContainText('AERA');
    await expect(choices.nth(1)).toContainText('AERA');
    await input.press('ArrowDown');
    await expect(choices.first()).toBeFocused();
    await page.screenshot({ path: `/tmp/et-kartenfeedback-after-${test.info().project.name}-${english ? 'en' : 'de'}-search.png` });
    await page.keyboard.press('Escape');
    await input.fill('Brammibals');
    await expect(choices.first()).toBeVisible();
    await input.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-detail-root=restaurant] h2')).toContainText('Brammibal');
  });
}

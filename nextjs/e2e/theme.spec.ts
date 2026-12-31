import { expect, test } from './test';
import AxeBuilder from '@axe-core/playwright';

for (const en of [false, true]) {
  test(`shared theme survives map switching and reload (${en ? 'EN' : 'DE'})`, async ({ page, isMobile }) => {
    await page.goto(en ? '/en/news' : '/news');
    await page.getByRole('button', { name: en ? 'Menu' : 'Menü', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Navigation', exact: true });
    await menu.getByRole('button', { name: en ? 'Dark' : 'Dunkel', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await menu.getByRole('link', { name: 'Map', exact: true }).click();
    const surface = page.locator(isMobile ? '.maplibregl-canvas' : '[data-overview-map]');
    await expect(surface).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(surface).toBeVisible();
    if (isMobile) await expect(page.locator('[data-overview-map]')).toHaveCount(0);
    const canvas = await surface.elementHandle();
    await page.getByRole('button', { name: en ? 'Menu' : 'Menü', exact: true }).click();
    await menu.getByRole('button', { name: en ? 'Light' : 'Hell', exact: true }).click();
    await menu.getByRole('button', { name: en ? 'Close' : 'Schließen', exact: true }).click();
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
    expect(await canvas!.evaluate(el => el.isConnected)).toBe(true);
    await page.reload();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  });
}

for (const route of ['/', '/news', '/news/gazzo-pizza-neukoelln', '/map?r=gazzo', '/kategorie/pizza', '/packs', '/must-eats', '/about', '/pack/pizza', '/contact', '/bezirk', '/restaurant/engelbecken']) {
  test(`dark contrast and layout: ${route}`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('et-theme', 'dark'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(route);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    if (route.startsWith('/map')) await expect(page.getByRole('dialog', { name: 'Gazzo', exact: true })).toBeVisible();
    else await expect(page.locator('h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
    expect(await page.locator('body').evaluate(body => body.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    await page.screenshot({ path: `/tmp/eat-this-color-modes/${test.info().project.name}-dark-${route.replaceAll('/', '-').replaceAll('?', '_')}.png` });
  });
}

test('dark map guest login remains readable', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('et-theme', 'dark');
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/map?r=gazzo');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  const detail = page.getByRole('dialog', { name: 'Gazzo', exact: true });
  await detail.getByRole('button', { name: 'Must Eat aufdecken', exact: true }).click();
  // Der erste Tipp öffnet das Must-Eat-Detail, erst die Karte dort fragt nach dem Konto.
  await page.locator('[data-detail-root=must-eat]').getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entdecke dein Starter Pack.', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'E-Mail-Adresse', exact: true })).toBeVisible();
  const check = async () => {
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
  };
  await check();
});

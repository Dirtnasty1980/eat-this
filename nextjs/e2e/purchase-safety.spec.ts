import { expect, test } from './test';

for (const en of [false, true]) {
  const prefix = en ? '/en' : '';
  for (const motion of ['reduce', 'no-preference'] as const) {
    test('pack transparency and guest withdrawal ' + (en ? 'en ' : 'de ') + motion, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      let requests = 0;
      await page.route('**/api/withdrawal', async (route) => {
        const body = route.request().postDataJSON();
        expect(body).toMatchObject({ packId: 'category-pizza', confirmed: true, locale: en ? 'en' : 'de' });
        requests++;
        await route.fulfill({ json: { received: '2026-12-10T12:00:00.000Z', reference: 'TEST-42', mailed: true } });
      });
      await page.goto(prefix + '/pack/pizza');
      await expect(page.getByText(en ? /cards? · \d+ free to view/ : /Karten? · \d+ frei sichtbar/).first()).toBeVisible();
      await expect(page.getByRole('button', { name: en ? 'Buy pack' : 'Pack kaufen', exact: true })).toBeEnabled();
      await page.getByRole('button', { name: en ? 'Sign in to check overlap' : 'Anmelden und Karten vergleichen' }).first().click();
      await expect(page.locator('[data-login-panel]')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-login-panel]')).toBeHidden();
      await page.goto(prefix + '/agb');
      const links = page.locator('main a[href$="/widerruf"]');
      await expect(links).toHaveCount(2);
      await expect(page.locator('#staticPageAgb-body a[href$="/widerruf"]')).toHaveCSS('font-weight', '700');
      await expect(page.locator('footer a[href$="/widerruf"]')).toHaveCSS('font-weight', '400');
      for (const link of await links.all()) {
        await expect(link).not.toHaveClass(/\bet-btn\b/);
        await expect(link).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      }
      const entry = page.getByRole('link', { name: en ? 'Withdraw from a contract' : 'Vertrag widerrufen' }).first();
      await entry.click();
      await expect(page).toHaveURL(new RegExp(prefix + '/widerruf$'));
      await page.getByLabel(en ? 'Full name' : 'Vor- und Nachname').fill('Test Person');
      await page.locator('input[type=email]').fill('guest@example.org');
      await page.getByRole('combobox').selectOption('category-pizza');
      const next = page.getByRole('button', { name: en ? 'Review details' : 'Weiter zur Prüfung' });
      await next.click();
      await expect(page.getByText('guest@example.org', { exact: false }).first()).toBeVisible();
      await page.getByRole('button', { name: en ? 'Edit details' : 'Angaben ändern' }).click();
      await next.click();
      expect(requests).toBe(0);
      await page.getByRole('button', { name: en ? 'Confirm withdrawal' : 'Widerruf bestätigen' }).click();
      await expect(page.getByText(/TEST-42/)).toBeVisible();
      expect(requests).toBe(1);
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}

test('search precedes pins and the map stays visible on first load', async ({ page }) => {
  await page.goto('/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeAttached();
  await expect(page.locator('[data-spot-pin][tabindex="0"]')).toHaveCount(1);
  const canvas = page.locator('[data-overview-map]');
  await expect(canvas).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const r = document.querySelector('[data-map-sheet]')!.getBoundingClientRect();
    return r.left > 100 || r.top > window.innerHeight * 0.35;
  })).toBe(true);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('input[name=map-search]')).toBeFocused();
  await page.keyboard.type('Gazzo');
  await expect(page.locator('input[name=map-search]')).toHaveValue('Gazzo');
  await expect(page.getByText('Gazzo', { exact: true }).first()).toBeVisible();
});

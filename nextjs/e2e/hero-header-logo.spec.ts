import { expect, test } from './test';

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`header logo appears after the hero logo leaves (${reducedMotion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/');
    const mark = page.locator('[data-hero-mark]');
    const navMark = page.locator('[data-nav-logo] > span');
    await expect(mark).toBeVisible();
    await expect(navMark).toBeHidden();
    if (isMobile) {
      // The server-rendered logo is visible before the navigation handles scroll.
      // Exercise the menu to establish that the header is interactive.
      const menu = page.getByRole('dialog', { name: 'Navigation' });
      await expect(async () => {
        if (!await menu.isVisible()) await page.locator('#burgerBtn').click();
        await expect(menu).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 15_000 });
      await menu.getByRole('button', { name: 'Schließen', exact: true }).click();
      await expect(menu).toBeHidden();
    }
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      const mark = document.querySelector('[data-hero-mark]');
      const distance = (mark?.getBoundingClientRect().bottom ?? 460) + 80;
      const el = document.querySelector('.app-pages');
      if (el && el.scrollHeight > el.clientHeight + 1) el.scrollBy(0, distance);
      else window.scrollBy(0, distance);
    });
    await expect(page.locator('html')).toHaveAttribute('data-hero-mark-out', '');
    if (isMobile) {
      // The phone header hides on downward scroll. Reveal it while the hero stays offscreen.
      await expect(page.locator('#navbar')).toHaveAttribute('data-visibility', 'collapsed');
      await page.evaluate(() => window.scrollBy(0, -32));
    }
    await expect(navMark).toBeVisible();
    await expect(navMark).toHaveCSS('background-image', /^url\("data:image\/webp/);
    await expect(mark).toHaveCSS('visibility', 'visible');
    await page.evaluate(() => {
      document.querySelector('.app-pages')?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    });
    await expect(navMark).toBeHidden();
    await expect(mark).toBeVisible();
  });
}

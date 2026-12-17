import { expect, test } from './test';

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`header logo appears after the hero logo leaves (${reducedMotion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/');
    const mark = page.locator('[data-hero-mark]');
    const navMark = page.locator('[data-nav-logo] img');
    await expect(mark).toBeVisible();
    await expect(navMark).toBeHidden();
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
    await expect(mark).toHaveCSS('visibility', 'visible');
    await page.evaluate(() => {
      document.querySelector('.app-pages')?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    });
    await expect(navMark).toBeHidden();
    await expect(mark).toBeVisible();
  });
}

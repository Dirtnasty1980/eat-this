import { expect, test } from './test';

for (const locale of ['de', 'en']) {
  test(`${locale} page titles share the category heading and red square`, async ({ page, isMobile }) => {
    test.setTimeout(80000);
    if (isMobile) await page.setViewportSize({ width: 320, height: 680 });
    if (locale === 'en') await page.addInitScript(() => localStorage.setItem('et-theme', 'dark'));
    await page.emulateMedia({
      colorScheme: locale === 'de' ? 'light' : 'dark',
      reducedMotion: locale === 'de' ? 'no-preference' : 'reduce',
    });
    let reference;
    for (const slug of ['kategorie', 'bezirk', 'news', 'must-eats', 'packs', 'about', 'contact', 'datenschutz']) {
      const prefix = locale === 'de' ? '' : '/en';
      await page.goto(`${prefix}/${slug}`, { waitUntil: 'domcontentloaded' });
      if (locale === 'en') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      const heading = page.locator('main h1');
      await expect(heading).toBeVisible();
      if (slug === 'news') {
        const read = page.getByRole('link', { name: locale === 'de' ? /^Lesen:/ : /^Read:/ }).first();
        await expect(read).toHaveCSS('border-radius', '2px');
      }
      await page.evaluate(() => document.fonts.ready);
      const { style, overflow, lines } = await heading.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const text = getComputedStyle(el);
        const dot = getComputedStyle(el, '::after');
        return {
          style: {
            left: Math.round(rect.left), top: Math.round(rect.top),
            font: text.fontFamily, weight: text.fontWeight, size: text.fontSize,
            tracking: text.letterSpacing, align: text.textAlign, leading: text.lineHeight,
            color: dot.backgroundColor, width: dot.width, height: dot.height,
          },
          overflow: el.scrollWidth - el.clientWidth,
          lines: Math.round(rect.height / parseFloat(text.lineHeight)),
        };
      });
      reference ??= style;
      expect(style, slug).toEqual(reference);
      expect(style.align).toBe('left');
      expect(style.color).toBe('rgb(217, 56, 42)');
      expect(style.width).toBe(style.height);
      expect(parseFloat(style.width)).toBeGreaterThan(0);
      expect(overflow, slug).toBeLessThanOrEqual(1);
      expect(lines, slug).toBeLessThanOrEqual(slug === 'news' || slug === 'packs' || locale === 'en' ? 2 : 1);
    }
  });
}

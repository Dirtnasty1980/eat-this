import { expect, test } from './test';

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test.describe(`article photos with motion preference ${reducedMotion}`, () => {
    test.use({ reducedMotion });
    test('separates paired photos and keeps single photos in the reading column', async ({ page, isMobile }) => {
      if (isMobile) await page.setViewportSize({ width: 360, height: 780 });
      await page.goto('/news/hier-saisonkueche-ueber-dem-alten-banktresor');
      await expect(page.locator('h1').first()).toContainText(/hier\./i);
      const pair = page.locator('[data-article-image-row]:has(> figure:nth-child(2):last-child)').first();
      const single = page.locator('figure[class*="inlineImage"] img').first();
      await expect(single).toBeVisible();
      await pair.scrollIntoViewIfNeeded();
      await expect(pair).toBeInViewport();
      const photos = pair.locator('img');
      await expect(photos).toHaveCount(2);
      await photos.evaluateAll(async images => Promise.all(images.map(image => (image as HTMLImageElement).decode())));
      const [a, b] = await photos.evaluateAll(images => images.map(image => {
        const { top, bottom, left, right, width } = image.getBoundingClientRect();
        return { top, bottom, left, right, width };
      }));
      const width = await page.evaluate(() => document.documentElement.clientWidth);
      const gap = isMobile ? b.top - a.bottom : b.left - a.right;
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(a.left).toBeCloseTo(0, 0);
      expect(b.right).toBeCloseTo(width, 0);
      expect(gap).toBeGreaterThanOrEqual(24);
      if (isMobile) {
        expect(a.width).toBeCloseTo(width, 0);
        expect(b.width).toBeCloseTo(width, 0);
      } else {
        expect(a.top).toBeCloseTo(b.top, 0);
        const caption = pair.locator('figcaption').first();
        await expect(caption).toHaveCSS('padding-left', '18px');
        expect((await single.boundingBox())!.width).toBeLessThanOrEqual(768);
        const triple = page.locator('[data-article-image-row]:has(> figure:nth-child(3))').first();
        expect((await triple.boundingBox())!.width).toBeLessThan(width);
      }
    });
  });
}

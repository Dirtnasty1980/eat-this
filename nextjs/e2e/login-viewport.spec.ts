import { expect, test } from './test';

for (const locale of ['de', 'en']) {
  test(`signup fits phones, tablets and rotation without scrolling (${locale})`, async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(locale === 'de' ? '/about' : '/en/about');
    await page.locator('#burgerBtn').click();
    await page.getByRole('dialog', { name: 'Navigation', exact: true }).getByRole('button', { name: locale === 'de' ? 'Anmelden' : 'Sign in', exact: true }).click();
    const dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox') });
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.locator('img[src*="starter-pack-front"]').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    for (const [width, height] of [[390, 664], [390, 844], [390, 740], [390, 710], [375, 667], [320, 568], [540, 720], [768, 1024], [820, 1180], [1180, 820], [1024, 768], [667, 375], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => dialog.evaluate(el => el.scrollHeight - el.clientHeight), { message: `${width}×${height} must not need scrolling` }).toBeLessThanOrEqual(1);
      for (const control of [dialog.locator('button[type="submit"]'), dialog.getByRole('link').last()]) {
        await expect(control).toBeVisible();
        // WebKit on Linux can retain the original 664px intersection root after
        // a resize. Measure all lines against the actual viewport and dialog.
        if (browserName === 'webkit') {
          await expect.poll(() => control.evaluate((element, size) => {
            const panel = element.closest('[role="dialog"]')!.getBoundingClientRect();
            const rect = element.getBoundingClientRect();
            return innerWidth === size.width && innerHeight === size.height &&
              rect.width > 0 && rect.height > 0 &&
              rect.left >= Math.max(0, panel.left) && rect.right <= Math.min(innerWidth, panel.right) &&
              rect.top >= Math.max(0, panel.top) && rect.bottom <= Math.min(innerHeight, panel.bottom);
          }, { width, height }), { message: `${width}×${height} must show the entire control` }).toBe(true);
        } else {
          await expect(control).toBeInViewport({ ratio: 1 });
        }
      }
      if (width <= 820 && height >= 1024) {
        expect((await dialog.boundingBox())!.height).toBeLessThanOrEqual(1000);
      }
      await page.screenshot({ path: `/tmp/eat-this-signup-fit-${locale}-${width}-${height}.png` });
    }
  });

  test(`email link opened in another browser keeps the address above the confirmation button (${locale})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: locale === 'de' ? 'no-preference' : 'reduce' });
    await page.goto(`${locale === 'de' ? '/' : '/en'}?mode=signIn&oobCode=example&apiKey=demo`, { waitUntil: 'domcontentloaded' });
    const dialog = page.locator('[data-email-login]');
    const address = dialog.getByRole('textbox');
    const confirm = dialog.getByRole('button', { name: locale === 'de' ? 'Anmeldung bestätigen' : 'Confirm sign-in' });
    await expect(address).toBeVisible();
    await expect(confirm).toBeDisabled();
    await page.evaluate(() => document.fonts.ready);
    const sizes = isMobile ? [[375, 667], [667, 375]] : [[1440, 900], [1280, 720], [1024, 600]];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => {
        const input = await address.boundingBox();
        const button = await confirm.boundingBox();
        return input && button && input.y >= 0 && input.y + input.height <= button.y &&
          button.y + button.height <= height && button.x >= 0 && button.x + button.width <= width &&
          Math.abs(input.x - button.x) < 1 && Math.abs(input.width - button.width) < 1;
      }, { message: `Address and confirmation must fit and align at ${width}×${height}` }).toBe(true);
    }
    await address.fill('mika@example.com');
    await expect(confirm).toBeEnabled();
  });
}

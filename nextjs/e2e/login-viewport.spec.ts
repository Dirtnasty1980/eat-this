import { expect, test, type Page } from './test';

async function setKeyboardViewport(page: Page, height?: number) {
  await page.evaluate(height => {
    if (height === undefined) Reflect.deleteProperty(visualViewport!, 'height');
    else Object.defineProperty(visualViewport!, 'height', { configurable: true, value: height });
    visualViewport!.dispatchEvent(new Event('resize'));
  }, height);
}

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

  test(`phone keyboard keeps the login title and form above the keys (${locale})`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Software keyboard on phones');
    await page.emulateMedia({ reducedMotion: locale === 'de' ? 'no-preference' : 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(locale === 'de' ? '/about' : '/en/about');
    await page.locator('#burgerBtn').click();
    await page.getByRole('dialog', { name: 'Navigation' }).getByRole('button', {
      name: locale === 'de' ? 'Anmelden' : 'Sign in', exact: true,
    }).click();
    const panel = page.locator('[data-login-panel]');
    const email = panel.getByRole('textbox');
    const pack = panel.locator('img[src*="starter-pack-front"]');
    await email.click();
    await page.evaluate(() => document.fonts.ready);
    for (const height of [410, 360]) {
      await setKeyboardViewport(page, height);
      await expect(pack).toBeHidden();
      await expect(panel.getByRole('heading')).toBeVisible();
      await expect(email).toBeFocused();
      await expect.poll(() => panel.getByRole('link').last().evaluate((el, height) => {
        const gap = height - el.getBoundingClientRect().bottom;
        return gap >= 0 && gap < 30;
      }, height)).toBe(true);
    }
    await email.fill('mika@example.com');
    await setKeyboardViewport(page);
    await expect(pack).toBeVisible();
    await expect(email).toHaveValue('mika@example.com');

    await page.setViewportSize({ width: 667, height: 375 });
    await email.fill('');
    await setKeyboardViewport(page, 170);
    await expect(panel.locator('label')).toHaveCSS('clip-path', 'none');
    await expect.poll(() => panel.locator('label').evaluate(el => {
      const label = el.getBoundingClientRect();
      const input = el.parentElement!.querySelector('input')!.getBoundingClientRect();
      return label.top >= 0 && label.height > 12 && label.bottom <= input.top && input.bottom <= 170;
    })).toBe(true);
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
    await expect(address).toHaveCSS('text-align', 'left');
    await expect(address).toHaveCSS('outline-style', 'none');
    await expect(confirm).toBeEnabled();
    if (isMobile) {
      for (const [width, height, available] of [[390, 844, 360], [375, 667, 300], [667, 375, 170]]) {
        await page.setViewportSize({ width, height });
        await address.focus();
        await setKeyboardViewport(page, available);
        for (const control of [address, confirm]) {
          await expect.poll(() => control.evaluate((el, available) => {
            const rect = el.getBoundingClientRect();
            return rect.top >= 0 && rect.height >= 44 && rect.bottom <= available &&
              rect.left >= 0 && rect.right <= innerWidth;
          }, available), { message: `Control above keyboard at ${width}×${available}` }).toBe(true);
        }
        await expect(address).toHaveValue('mika@example.com');
        await setKeyboardViewport(page);
      }
    }
  });
}

test('starter pack centers the phone intro and only makes room for feedback when needed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const section = page.locator('[data-hub-starter]');
  const heading = section.getByRole('heading');
  const email = section.getByRole('textbox');
  const submit = section.locator('button[type="submit"]');
  await expect(heading).toHaveCSS('text-align', 'center');
  await expect(section.locator('h2 + p')).toHaveCSS('text-align', 'center');
  await page.evaluate(() => document.fonts.ready);
  const gap = () => section.evaluate(el => {
    const field = el.querySelector('input')!.getBoundingClientRect();
    return el.querySelector('button[type="submit"]')!.getBoundingClientRect().top - field.bottom;
  });
  await expect.poll(gap).toBeCloseTo(12, 0);
  await email.fill('ungültig');
  await submit.click();
  await expect(section.getByRole('alert')).toBeVisible();
  expect(await gap()).toBeGreaterThan(12);
  await email.fill('');
  await expect.poll(gap).toBeCloseTo(12, 0);
});

test('starter pack keeps a visible email label while typing', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const form = page.locator('[data-hub-starter] form');
  const email = form.getByRole('textbox');
  await email.focus();
  await expect(email).toBeFocused();
  await expect(form.locator('label')).toHaveText('E-Mail');
  await expect.poll(() => form.locator('label').evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(12);
  await expect(email).toHaveCSS('outline-style', 'none');
});

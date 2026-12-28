import { expect, test } from './test';
import AxeBuilder from '@axe-core/playwright';

for (const english of [false, true]) {
  test(`login window keeps its form and keyboard navigation usable (${english ? 'EN' : 'DE'})`, async ({ page, isMobile }, info) => {
    await page.addInitScript(dark => localStorage.setItem('et-theme', dark ? 'dark' : 'light'), english);
    await page.emulateMedia({ reducedMotion: english ? 'reduce' : 'no-preference' });
    await page.goto(`${english ? '/en' : ''}/map?r=gazzo`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-spot-pin]').first().waitFor({ state: 'visible' });
    const opener = page.locator('[data-detail-root="restaurant"]').getByRole('button', { name: english ? /^Heart this spot\b/ : /^Spot herzen\b/ });
    // WebKit does not focus buttons on pointer clicks. Enter from an
    // explicitly focused trigger to verify keyboard focus restoration.
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox') });
    await expect(dialog).toHaveAccessibleName(/.+/);
    const close = dialog.getByRole('button', { name: english ? 'Close' : 'Schließen', exact: true });
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await expect(dialog).toHaveCSS('background-color', 'rgb(207, 63, 47)');
    await expect(dialog).toHaveCSS('background-image', 'none');
    await expect(dialog).toHaveCSS('border-width', '0px');
    await expect(dialog).toHaveCSS('box-shadow', 'none');
    const backdrop = dialog.locator('..');
    await expect(backdrop).toHaveCSS('background-image', 'none');
    await expect(backdrop).toHaveCSS('background-color', 'rgb(207, 63, 47)');
    await expect(backdrop).toHaveCSS('backdrop-filter', 'none');
    await expect(dialog.locator('img[src*="starter-pack-front"]')).toHaveCount(1);
    await expect(dialog.locator('img[src*="starter-pack-front"]')).toHaveAttribute('src', /starter-pack-front\.webp/);
    const sizes = isMobile ? [{ width: 390, height: 844 }, { width: 390, height: 710 }, { width: 375, height: 667 }, { width: 320, height: 568 }] : [{ width: 1440, height: 1000 }, { width: 1024, height: 600 }];
    for (const viewport of sizes) {
      await page.setViewportSize(viewport);
      await expect.poll(() => dialog.evaluate((element, size) => {
        const bounds = element.getBoundingClientRect();
        return bounds.left >= 0 && bounds.top >= 0 && bounds.right <= size.width && bounds.bottom <= size.height;
      }, viewport)).toBe(true);
      if (isMobile) {
        await expect.poll(() => dialog.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
        // Measured, not toBeInViewport: after setViewportSize grows the page
        // past the iPhone's own height, WebKit's IntersectionObserver keeps
        // the old viewport and reports a fully visible link as ratio 0.
        await expect.poll(() => dialog.getByRole('link').last().evaluate((element, size) => {
          const bounds = element.getBoundingClientRect();
          return bounds.height > 0 && bounds.top >= 0 && bounds.bottom <= size.height;
        }, viewport)).toBe(true);
      }
      const submit = dialog.locator('button[type="submit"]');
      await expect.poll(() => submit.evaluate((element, size) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= size.width
          && rect.top >= 0 && rect.bottom <= size.height;
      }, viewport)).toBe(true);
      if (!isMobile) await expect(close).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize(sizes[0]);
    const email = dialog.getByRole('textbox');
    await expect(email).toHaveCSS('mask-image', 'none');
    await expect(email).toHaveCSS('box-shadow', 'none');
    await expect(email).toHaveCSS('text-align', 'left');
    await email.click();
    await expect(email).toBeFocused();
    await expect(email).toHaveCSS('mask-image', 'none');
    await expect(email).toHaveCSS('box-shadow', 'none');
    await expect(email).toHaveCSS('outline-style', 'none');
    await expect(email).toHaveCSS('border-width', '0px');
    await expect.poll(() => email.evaluate(el => getComputedStyle(el, '::placeholder').opacity)).toBe('0');
    await email.fill('mika@example.com');
    await expect(email).toHaveCSS('text-align', 'left');
    await page.screenshot({ path: `/tmp/eat-this-login-field/focus-${info.project.name}-${english ? 'en' : 'de'}.png` });
    await close.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('link').last()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await dialog.getByRole('textbox').fill('keine-adresse');
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByRole('alert')).toBeVisible();
    const a11y = await new AxeBuilder({ page }).include('[role="dialog"][aria-modal="true"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(a11y.violations).toEqual([]);
    await page.screenshot({ path: `/tmp/eat-this-login-window/${info.project.name}-${english ? 'en' : 'de'}.png` });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    if(isMobile) await close.click(); else await page.mouse.click(2, 2);
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });
}

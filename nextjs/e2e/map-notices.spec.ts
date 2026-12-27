import { expect, test } from './test';

for (const locale of ['de', 'en']) {
  test(`map notices keep location help legible and usable (${locale})`, async ({ page, isMobile }) => {
    const de = locale === 'de';
    if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: de ? 'no-preference' : 'reduce' });
    await page.addInitScript(dark => {
      if (dark) localStorage.setItem('et-theme', 'dark');
      const denied = (_ok: PositionCallback, fail: PositionErrorCallback) => {
        fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError);
        return 1;
      };
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true, value: { getCurrentPosition: denied, watchPosition: denied, clearWatch() {} },
      });
    }, !de);
    await page.goto(de ? '/map' : '/en/map');
    await page.waitForFunction(() => typeof window.showNotice === 'function');
    await page.locator('[data-locate-fab]:visible').first().click();
    const dialog = page.locator('.notification[role="dialog"]');
    await expect(dialog).toHaveAccessibleName(de ? 'Blockiert' : 'Blocked');
    const title = dialog.locator('.notification-title');
    expect(await title.evaluate(el => getComputedStyle(el, '::after').backgroundColor)).toBe('rgb(217, 56, 42)');
    for (const button of await dialog.getByRole('button').all()) await expect(button).toHaveCSS('border-radius', '2px');
    await dialog.locator('.notification-primary').click();
    await expect(dialog).toHaveAccessibleName(de ? 'So gibst du ihn frei' : 'How to turn it on');
    await expect(dialog.getByRole('listitem').first()).toBeVisible();
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.locator('.notification-quiet').click();
    await expect(dialog).toBeHidden();
  });
}

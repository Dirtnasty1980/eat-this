import { expect, test } from './test';

for (const theme of ['light', 'dark']) {
  test(`map actions stay free of frames and retain keyboard focus (${theme})`, async ({ page, isMobile }, info) => {
    const english = theme === 'dark';
    const prefix = english ? '/en' : '';
    await page.addInitScript(value => {
      localStorage.setItem('et-theme', value);
    }, theme);
    await page.emulateMedia({ reducedMotion: english ? 'reduce' : 'no-preference' });
    await page.goto(`${prefix}/map?me=mustead-main-1`, { waitUntil: 'domcontentloaded' });
    const detail = page.locator('[data-detail-root="must-eat"]');
    const how = detail.getByRole('button', { name: english ? /How does it work/ : /Wie funktioniert/ });
    if (!isMobile) await how.hover();
    await expect(how).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(how).toHaveCSS('box-shadow', 'none');
    await page.keyboard.press('Tab');
    await how.focus();
    await expect(how).toHaveCSS('outline-style', 'none');
    await how.click();
    await page.getByRole('button', { name: english ? 'Skip' : 'Überspringen', exact: true }).click();
    await expect(how).toBeFocused();

    const restaurant = detail.getByRole('button', { name: new RegExp(`^${english ? 'In the restaurant' : 'Im Restaurant'} `, 'i') });
    if (!isMobile) await restaurant.hover();
    await expect(restaurant).toHaveCSS('box-shadow', 'none');
    await page.keyboard.press('Tab');
    await restaurant.focus();
    await expect(restaurant).toHaveCSS('outline-style', 'solid');
    await expect(restaurant).toHaveCSS('outline-width', '2px');
    const close = detail.getByRole('button', { name: english ? 'To the spot' : 'Zum Spot', exact: true });
    await close.focus();
    await expect(close).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(close).toHaveCSS('background-image', 'none');
    await expect(close).toHaveCSS('outline-style', 'none');
    await page.screenshot({ path: `/tmp/eat-this-map-hover/detail-${info.project.name}-${theme}.png` });

    await page.goto(`${prefix}/map`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-spot-pin]').first().waitFor({ state: 'visible' });
    const search = page.getByRole('searchbox', { name: english ? 'Search' : 'Suche', exact: true });
    // On the phone the field is folded away until the glass is tapped.
    if (isMobile) await page.getByRole('search').locator('label').click();
    else await search.click();
    await expect(search).toBeFocused();
    const toolbar = search.locator('..');
    await expect(toolbar).toHaveCSS('outline-style', 'none');
    await expect(toolbar).toHaveCSS('box-shadow', 'none');

    await page.goto(`${prefix}/map?r=gazzo`, { waitUntil: 'domcontentloaded' });
    const cta = page.locator('[data-detail-root="restaurant"]').getByRole('button', { name: english ? 'Sign up' : 'Anmelden', exact: true });
    if (!isMobile) await cta.hover();
    else {
      await page.keyboard.press('Tab');
      await cta.focus();
    }
    // On the red pack poster the white button turns ink on hover; focus is the house yellow.
    await expect(cta).toHaveCSS('background-color', isMobile ? 'rgb(255, 198, 0)' : 'rgb(21, 18, 14)');
    await expect(cta).toHaveCSS('color', isMobile ? 'rgb(21, 18, 14)' : 'rgb(255, 255, 255)');
  });
}

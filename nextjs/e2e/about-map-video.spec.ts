import { expect, test } from './test';

for (const locale of ['de', 'en'] as const) {
  for (const reduced of [false, true]) {
    test(`About map demo playback and map link (${locale}, reduced ${reduced})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      const prefix = locale === 'en' ? '/en' : '';
      await page.goto(`${prefix}/about`);
      const section = page.locator('#staticPageAbout');
      const video = section.locator('video');
      const toggle = section.getByRole('button', { name: /Video|video/ });
      const phone = section.getByRole('link', { name: locale === 'de' ? 'Food Map öffnen' : 'Open the food map', exact: true });
      await video.scrollIntoViewIfNeeded();
      const poster = phone.locator('img');
      await expect(poster).toHaveAttribute('src', `/pics/home-map/map-demo-kitten-deli-bar-basta-${locale}.webp`);
      if (reduced) {
        await expect(poster).toBeVisible();
        await expect(video).not.toHaveAttribute('src');
        await toggle.click();
      }
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
      await expect(poster).toBeHidden();
      await expect(video).toHaveJSProperty('muted', true);
      await expect(video).toHaveJSProperty('loop', true);
      await toggle.click();
      await expect(video).toHaveJSProperty('paused', true);
      await expect(poster).toBeHidden();
      await toggle.click();
      await expect(video).toHaveJSProperty('paused', false);
      await page.locator('[data-site-footer]').scrollIntoViewIfNeeded();
      await expect(video).toHaveJSProperty('paused', true);
      await phone.click();
      await expect(page).toHaveURL(`${prefix}/map`);
    });
  }
}

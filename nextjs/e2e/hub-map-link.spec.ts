import { expect, test } from './test';

test.use({ permissions: [] });

for (const english of [false, true]) {
  const prefix = english ? '/en' : '';
  for (const motion of ['reduce', 'no-preference'] as const) {
    for (const [hub, path, chip] of [
      ['lunch', '/kategorie/lunch', 'Prenzlauer Berg'],
      ['district', '/bezirk/prenzlauer-berg', 'Lunch'],
    ] as const) {
      test(`${hub} opens the filtered map (${english ? 'EN' : 'DE'}, ${motion})`, async ({ page }, info) => {
        if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 740 });
        await page.emulateMedia({ reducedMotion: motion });
        await page.goto(prefix + path);
        const rail = page.locator('[data-filtered] [role=group]').first();
        const key = [info.project.name, hub, english ? 'en' : 'de', motion].join('-');
        await expect(rail).toBeVisible();
        const link = page.locator('[data-filtered]').getByRole('link', { name: english ? 'View map' : 'Zur Map', exact: true });
        const base = hub === 'lunch' ? 'cat=lunch' : 'bezirk=prenzlauer-berg';
        await expect(link).toHaveAttribute('href', prefix + '/map?' + base);
        await expect(link).toBeInViewport();
        await page.screenshot({ path: '/tmp/et-r19-after-' + key + '.png' });

        const both = motion === 'reduce';
        if (both) {
          await rail.getByRole('button', { name: chip, exact: true }).click();
          await expect(link).toHaveAttribute('href', prefix + '/map?cat=lunch&bezirk=prenzlauer-berg');
          await expect(link).toBeInViewport();
        }
        await link.click();
        await expect(page).toHaveURL(url => url.pathname === prefix + '/map');
        const row = page.locator('[data-filter-chip-row]');
        if (both || hub === 'lunch') await expect(row.getByRole('button', { name: 'Lunch', exact: true })).toBeVisible();
        if (both || hub === 'district') await expect(row.getByRole('button', { name: 'Prenzlauer Berg', exact: true })).toBeVisible();
        expect(await page.evaluate(async () => (await navigator.permissions.query({ name: 'geolocation' })).state)).toBe('denied');
      });
    }
  }
}

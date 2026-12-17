import { expect, test } from './test';

for (const locale of ['de', 'en'] as const) {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`${locale} hero is open and usable before application JavaScript (${reducedMotion})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await page.route('**/_next/static/**/*.js', (route) => route.abort());
      await page.goto(locale === 'de' ? '/' : '/en', { waitUntil: 'domcontentloaded' });
      const headline = page.getByRole('heading', { level: 1, name: 'We tell you what to eat' });
      await expect(headline).toBeVisible();
      const ink = headline.locator('svg mask');
      await expect(ink).toHaveCount(2);
      const stroke = ink.first().locator('path').first();
      await expect(stroke).toHaveCSS('animation-name', reducedMotion === 'reduce' ? 'none' : /writeStroke/);
      const cards = page.locator('[data-hero-card]');
      const images = cards.locator('img');
      await expect(cards).toHaveCount(3);
      await expect(images).toHaveCount(3);
      for (const image of await images.all()) {
        await expect(image).toBeVisible();
        await expect(image).toHaveJSProperty('complete', true);
        expect(await image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(
          0
        );
        await expect(image).toHaveCSS('transform', 'none');
      }
      await expect(images.first()).toHaveAttribute('fetchpriority', 'auto');
      await expect(images.nth(1)).toHaveAttribute('fetchpriority', 'auto');
      await expect(images.last()).toHaveAttribute('fetchpriority', 'high');
      const spread = await cards.evaluateAll((nodes) => {
        const boxes = nodes.map((node) => node.getBoundingClientRect());
        return (
          (Math.max(...boxes.map((box) => box.x)) - Math.min(...boxes.map((box) => box.x))) /
          boxes[0].width
        );
      });
      expect(spread).toBeGreaterThan(1);
      const cta = page.locator('[data-hero-actions] .et-btn');
      await expect(cta).toBeVisible();
      await expect(cta).toHaveText(locale === 'de' ? 'Map öffnen' : 'Explore the map');
      await expect(page.locator('[data-hero-actions] p')).toHaveText(
        locale === 'de'
          ? 'Berlins Must Eats. Auf der Map entdecken, vor Ort probieren und als Sammelkarten verewigen.'
          : 'Berlin’s Must Eats. Discover them on the map, try them in person and collect the cards.',
      );
      await cta.click();
      await expect(page).toHaveURL(new RegExp(`${locale === 'en' ? '/en' : ''}/map$`));
    });
  }
}

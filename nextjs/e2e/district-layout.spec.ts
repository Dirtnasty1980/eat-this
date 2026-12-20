import { expect, test } from './test';

for (const prefix of ['', '/en']) {
  test(`Mitte places a full-width magazine between the favorites and directory (${prefix || 'de'})`, async ({ page }, info) => {
    const desktop = info.project.name === 'desktop';
    if (!desktop) await page.setViewportSize({ width: 360, height: 780 });
    await page.emulateMedia({ reducedMotion: prefix ? 'reduce' : 'no-preference' });
    await page.goto(prefix + '/bezirk/mitte');
    await expect(page.locator('main h1')).toContainText('Mitte');
    await page.evaluate(() => document.fonts.ready);

    const cards = page.locator('main section').filter({ hasText: 'Favorites' }).first().locator('[data-spot-card]');
    const rows = await cards.evaluateAll(items => items.map(item => {
      const { x, y, right } = item.getBoundingClientRect();
      return { x, y, right };
    }));
    expect(rows.length).toBeGreaterThanOrEqual(3);
    if (desktop) {
      expect.soft(rows.at(-1)!.y).toBe(rows.at(-2)!.y);
      expect.soft(rows.at(-1)!.right).toBeCloseTo(page.viewportSize()!.width - rows[0].x, 0);
    }
    await expect.soft(page.locator('main [data-filtered]')).toHaveCount(0, { timeout: 500 });

    const magazine = page.getByRole('region', { name: prefix ? 'Magazine' : 'Magazin', exact: true });
    await expect(page.locator('main > section > h2')).toHaveText([
      'Favorites', prefix ? 'Magazine' : 'Magazin', prefix ? 'More spots in Mitte' : 'Weitere Spots in Mitte',
    ]);
    const shelf = (await magazine.boundingBox())!;
    expect(shelf.x).toBeCloseTo(0, 0);
    expect(shelf.width).toBeCloseTo(page.viewportSize()!.width, 0);
    const heading = (await magazine.getByRole('heading', { level: 2 }).boundingBox())!;
    const covers = magazine.locator('[data-magazine-cover]');
    await expect(covers).toHaveCount(2);
    const first = (await covers.first().boundingBox())!;
    const second = (await covers.last().boundingBox())!;
    expect(first.width).toBeGreaterThanOrEqual(desktop ? 180 : 130);
    expect(second.width).toBeCloseTo(first.width, 0);
    expect(second.x).toBeGreaterThan(first.x + first.width * .65);
    if (desktop) expect(heading.x).toBeGreaterThan(second.x + second.width);
    else expect(heading.y + heading.height).toBeLessThan(first.y);
    await expect(magazine.locator('a.et-btn')).toHaveAttribute('href', prefix + '/news');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await covers.first().click();
    await expect(page).toHaveURL(prefix + '/news/restaurants-mitte');
  });
}

test('districts with one issue or none use the space available', async ({ page }) => {
  await page.goto('/bezirk/prenzlauer-berg');
  const magazine = page.getByRole('region', { name: 'Magazin', exact: true });
  await expect(magazine.locator('[data-magazine-cover]')).toHaveCount(1);
  await expect(magazine.locator('li a')).toHaveAttribute('href', '/news/restaurants-prenzlauer-berg');
  await expect(magazine.getByRole('link', { name: 'Zum Magazin' })).toHaveAttribute('href', '/news');
  await page.goto('/bezirk/wedding');
  await expect(page.locator('main > section > h2')).toHaveText(['Favorites', 'Weitere Spots in Wedding']);
  await expect(magazine).toHaveCount(0);
});

test('district map, compact directory and return to the district title', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/bezirk/mitte');
  const header = page.locator('[data-district-header]');
  await expect(header.getByRole('link', { name: 'Zur Map' })).toHaveAttribute('href', '/map?bezirk=mitte');
  await expect(header.locator('img')).toHaveCount(2);
  const back = page.getByRole('button', { name: 'Nach oben' });
  await expect(back).toHaveCount(0);
  const list = page.getByRole('region', { name: 'Weitere Spots in Mitte' });
  const entry = list.locator('[data-spot-card]').nth(4);
  await entry.scrollIntoViewIfNeeded();
  await expect(entry).toBeInViewport();
  expect((await entry.locator('[data-spot-photo]').boundingBox())!.width).toBeLessThanOrEqual(121);
  await expect(back).toHaveCount(0);
  await page.evaluate(() => window.scrollBy(0, -180));
  await back.click();
  await expect(page.locator('h1')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(back).toHaveCount(0);
});

test('district names and their full stop fit on narrow phones', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const slug of ['wedding', 'schoeneberg', 'kreuzberg']) {
    await page.goto('/bezirk/' + slug);
    const heading = page.locator('[data-district-header] h1');
    await expect(heading).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const { height, lineHeight, width } = await heading.evaluate(el => ({
      height: el.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
      width: document.documentElement.scrollWidth,
    }));
    expect(height, slug).toBeCloseTo(lineHeight, 0);
    expect(width, slug).toBe(320);
  }
});

test('district footer stays centered after resizing a wide page to a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/bezirk/wedding');
  const logo = page.locator('[data-site-footer] h2 img');
  await logo.scrollIntoViewIfNeeded();
  await logo.evaluate(el => (el as HTMLImageElement).decode());
  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const box = (await logo.boundingBox())!;
  expect(box.x + box.width / 2).toBeCloseTo(160, 0);
});

test('tablet and landscape favorites leave no single card on a row', async ({ page }) => {
  for (const [path, width, height] of [
    ['/bezirk/mitte', 844, 390],
    ['/bezirk/kreuzberg', 992, 804],
    ['/kategorie/sweets', 768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    const sizes = await page.locator('#restaurants [data-spot-card]').evaluateAll(cards => {
      const tops = cards.map(card => Math.round(card.getBoundingClientRect().top));
      return [...new Set(tops)].map(y => tops.filter(top => top === y).length);
    });
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes).not.toContain(1);
  }
});

import { expect, test } from './test';

for (const prefix of ['', '/en']) {
  test(`Mitte stacks magazine rows between the favorites and directory (${prefix || 'de'})`, async ({ page }, info) => {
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
      for (const [i, card] of rows.entries()) {
        expect(card.x).toBeCloseTo(rows[i % 3].x, 0);
        expect(card.y).toBe(rows[i - i % 3].y);
      }
      const width = rows[0].right - rows[0].x;
      expect(rows.every(row => Math.abs(row.right - row.x - width) < 1)).toBe(true);
    }
    await expect.soft(page.locator('main [data-filtered]')).toHaveCount(0, { timeout: 500 });

    const magazine = page.getByRole('region', { name: prefix ? 'Magazine' : 'Magazin', exact: true });
    await expect(page.locator('main > section > h2')).toHaveText([
      'Favorites', prefix ? 'Magazine' : 'Magazin', prefix ? 'More spots in Mitte' : 'Weitere Spots in Mitte',
    ]);
    const list = (await magazine.getByRole('list').boundingBox())!;
    expect(list.x).toBeCloseTo(desktop ? rows[0].x : 0, 0);
    expect(list.width).toBeCloseTo(page.viewportSize()!.width - 2 * list.x, 0);
    const heading = (await magazine.getByRole('heading', { level: 2 }).boundingBox())!;
    const covers = magazine.locator('[data-magazine-cover]');
    await expect(covers).toHaveCount(2);
    const first = (await covers.first().boundingBox())!;
    const second = (await covers.last().boundingBox())!;
    expect(first.width).toBeGreaterThanOrEqual(desktop ? 130 : 78);
    expect(second.width).toBeCloseTo(first.width, 0);
    expect(second.x).toBeCloseTo(first.x, 0);
    expect(second.y).toBeGreaterThan(first.y + first.height);
    expect(heading.y + heading.height).toBeLessThan(first.y);
    await expect(magazine.locator('time[datetime]')).toHaveCount(2);
    for (const link of await magazine.locator('li a').all()) {
      const title = (await link.locator('strong').boundingBox())!;
      expect(title.x).toBeGreaterThan(first.x + first.width);
      await expect(link).toHaveAccessibleName(/^Issue \d+ · .+/);
    }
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

test('Must Eat sits at the foot of the card, clear of the photo edge', async ({ page }) => {
  await page.goto('/kategorie/pizza');
  await page.evaluate(() => document.fonts.ready);
  const badges = page.locator('#restaurants .et-label-must-eat');
  await expect(badges.first()).toBeVisible();
  for (const badge of await badges.all()) {
    const { gap, atFoot, offset } = await badge.evaluate(el => {
      const photo = el.closest('article')!.querySelector('[data-spot-photo]')!.getBoundingClientRect();
      const front = el.previousElementSibling!;
      const card = front.getBoundingClientRect();
      const label = el.getBoundingClientRect();
      const angle = parseFloat(getComputedStyle(front).rotate) * Math.PI / 180;
      const foot = card.x + card.width / 2 - Math.sin(angle) * front.clientHeight / 2;
      return {
        gap: label.top - photo.bottom,
        offset: Math.abs(foot - (label.x + label.width / 2)),
        atFoot: label.top < card.bottom && label.bottom > card.bottom,
      };
    });
    expect(gap).toBeGreaterThan(6);
    expect(atFoot).toBe(true);
    expect(offset).toBeLessThan(2);
  }
});

test('district favorite labels stay white when the card is hovered', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Mouse hover');
  await page.goto('/bezirk/charlottenburg');
  const card = page.locator('#restaurants [data-spot-card]').first();
  const label = card.locator('h3 a');
  await card.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  const background = await label.evaluate(el => getComputedStyle(el).backgroundColor);
  for (const part of ['[data-spot-photo]', 'h3 a', 'p']) {
    const box = (await card.locator(part).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(label).not.toHaveCSS('background-color', background);
    await expect(label).toHaveCSS('color', 'rgb(255, 255, 255)');
  }
});

test('district map, photo directory and return to the district title', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/bezirk/mitte');
  const header = page.locator('[data-district-header]');
  await expect(header.getByRole('link', { name: 'Zur Map' })).toHaveAttribute('href', '/map?bezirk=mitte');
  await expect(header.locator('img')).toHaveCount(0);
  await expect(header.locator('[data-district-outline]')).toBeVisible();
  const back = page.getByRole('button', { name: 'Nach oben' });
  await expect(back).toHaveCount(0);
  const list = page.getByRole('region', { name: 'Weitere Spots in Mitte' });
  const entry = list.locator('[data-spot-card]:has([data-spot-photo] img)').nth(4);
  await entry.scrollIntoViewIfNeeded();
  await expect(entry).toBeInViewport();
  await expect(entry.locator('[data-spot-variant="directory"]')).toBeVisible();
  for (const variant of ['featured', 'directory']) {
    const card = page.locator(`[data-spot-variant="${variant}"]`).filter({ has: page.locator('p') }).first();
    await expect(card.locator('h3 a')).toHaveCount(1);
    await expect(card.locator('p')).toBeVisible();
  }
  await expect(list.locator('.et-label-must-eat')).toHaveCount(0);
  const photo = (await entry.locator('[data-spot-photo]').boundingBox())!;
  const row = (await entry.boundingBox())!;
  await expect(list.getByRole('img', { name: 'Eat This Favorite', includeHidden: true })).toHaveCount(0);
  const favoriteCard = page.locator('#restaurants [data-spot-card]').first();
  const badge = favoriteCard.getByRole('img', { name: 'Eat This Favorite', exact: true, includeHidden: true });
  expect(photo.width).toBeCloseTo(row.width, 0);
  if (isMobile) {
    const favorite = (await favoriteCard.locator('[data-spot-photo]').boundingBox())!;
    expect(photo.width).toBeCloseTo(favorite.width, 0);
    expect(photo.height).toBeCloseTo(favorite.height, 0);
    expect(photo.width / photo.height).toBeCloseTo(4 / 3, 2);
    await expect(badge).toBeVisible();
    await expect(badge.locator('img')).toBeVisible();
    const label = (await badge.boundingBox())!;
    const name = (await favoriteCard.locator('h3').boundingBox())!;
    expect(label.y).toBeGreaterThan(favorite.y);
    expect(label.y + label.height).toBeLessThan(name.y);
    expect(label.x + label.width).toBeLessThan(favorite.x + favorite.width);
    await expect(entry).toHaveCSS('border-top-width', '0px');
  } else {
    await expect(badge).toBeHidden();
    expect(photo.width / photo.height).toBeCloseTo(2.08, 2);
  }
  await expect(back).toHaveCount(0);
  await page.evaluate(() => window.scrollBy(0, -180));
  await back.click();
  await expect(page.locator('h1')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(back).toHaveCount(0);
});

test('district grids keep consistent column widths through the last row', async ({ page, isMobile }) => {
  for (const slug of ['kreuzberg', 'prenzlauer-berg', 'steglitz']) {
    await page.goto('/bezirk/' + slug, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    for (const variant of ['featured', 'directory']) {
      const cards = page.locator(`[data-spot-variant="${variant}"]`);
      const sizes = await cards.evaluateAll(items => items.map(item => {
        const { width, height } = item.getBoundingClientRect();
        const label = item.querySelector('h3')!.getBoundingClientRect();
        const text = item.querySelector('p')?.getBoundingClientRect();
        return { width, height, overlap: text && text.top < label.bottom };
      }));
      expect(sizes.length).toBeGreaterThan(0);
      expect(sizes.some(size => size.overlap), slug).toBe(false);
      expect(sizes.every(size => Math.abs(size.width - sizes[0].width) < 1), slug).toBe(true);
      if (!isMobile && variant === 'directory') {
        const grid = page.locator('[data-issue-spots="directory"]');
        const column = await grid.evaluate(el => (el.clientWidth - parseFloat(getComputedStyle(el).columnGap)) / 2);
        expect(Math.abs(sizes[0].width - column), slug).toBeLessThan(1);
      }
      if (!isMobile && variant === 'featured') expect(sizes.every(size => Math.abs(size.height - sizes[0].height) < 1), slug).toBe(true);
    }
    const count = await page.locator('[data-spot-variant="directory"]').count();
    await expect(page.locator('#district-more-title')).toContainText(count === 1 ? 'Noch ein Spot in' : 'Weitere Spots in');
  }
});

test('the first spot photos are in view on a short desktop screen', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const slug of ['steglitz', 'neukoelln', 'prenzlauer-berg']) {
    await page.goto('/bezirk/' + slug);
    await page.evaluate(() => document.fonts.ready);
    const photo = page.locator('#restaurants [data-spot-photo]').first();
    const bounds = (await photo.boundingBox())!;
    expect(720 - bounds.y, slug).toBeGreaterThanOrEqual(120);
  }
});

test('the complete red district outline stays clear of the intro', async ({ page, isMobile }) => {
  await page.goto('/bezirk/neukoelln');
  await page.evaluate(() => document.fonts.ready);
  const header = page.locator('[data-district-header]');
  const heading = header.locator('h1');
  const dot = await heading.evaluate(el => getComputedStyle(el, '::after').backgroundColor);
  expect(dot).toBe(await heading.evaluate(el => getComputedStyle(el).color));
  const shape = header.locator('[data-district-outline] path');
  await expect(shape).toHaveCSS('fill', 'rgb(217, 56, 42)');
  const outline = (await shape.boundingBox())!;
  const title = (await heading.boundingBox())!;
  const intro = (await header.locator('p').boundingBox())!;
  const { width, height } = page.viewportSize()!;
  if (isMobile) {
    expect(outline.y + outline.height).toBeLessThan(title.y);
  } else {
    expect(outline.height).toBeGreaterThan(Math.min(width * .3, height * .3, 350));
    expect(outline.x).toBeGreaterThanOrEqual(title.x + title.width);
    expect(outline.y).toBeLessThan(title.y + title.height);
    expect(outline.y + outline.height).toBeGreaterThan(title.y);
  }
  expect(outline.x + outline.width).toBeLessThan(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  if (intro.x + intro.width > outline.x) expect(outline.y + outline.height).toBeLessThan(intro.y);
});

test('district outlines fit beside Berlin on phones and beside the title on desktop', async ({ page, isMobile }) => {
  for (const slug of ['charlottenburg', 'kreuzberg', 'prenzlauer-berg', 'schoeneberg', 'steglitz']) {
    await page.goto('/bezirk/' + slug);
    const header = page.locator('[data-district-header]');
    await page.evaluate(() => document.fonts.ready);
    for (const width of isMobile ? [320, 390, 488] : [900, 1280, 1920]) {
      await page.setViewportSize({ width, height: 804 });
      await page.waitForFunction(target => window.innerWidth === target, width);
      const { title, bounds, outline, intro, berlin } = await header.evaluate(el => ({
        title: el.querySelector('h1')!.getBoundingClientRect().toJSON(),
        bounds: el.getBoundingClientRect().toJSON(),
        outline: el.querySelector('[data-district-outline] path')!.getBoundingClientRect().toJSON(),
        intro: el.querySelector('p')!.getBoundingClientRect().toJSON(),
        berlin: el.querySelector('a[href="/bezirk"]')!.getBoundingClientRect().toJSON(),
      }));
      if (isMobile) {
        expect(outline.left, slug).toBeGreaterThan(berlin.right);
        expect(outline.bottom, slug).toBeLessThan(title.top);
        expect(outline.height, slug).toBeLessThanOrEqual(104);
      } else {
        expect(outline.left, slug).toBeGreaterThanOrEqual(title.right);
      }
      expect(outline.left, slug).toBeGreaterThanOrEqual(bounds.left);
      expect(outline.right, slug).toBeLessThanOrEqual(bounds.right);
      expect(outline.top, slug).toBeGreaterThan(bounds.top);
      expect(outline.bottom, slug).toBeLessThan(bounds.bottom);
      expect(outline.left >= intro.right || outline.bottom < intro.top, slug).toBe(true);
    }
  }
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

test('tablet and landscape favorites fill three columns from the left', async ({ page }) => {
  for (const [path, width, height] of [
    ['/bezirk/mitte', 844, 390],
    ['/bezirk/kreuzberg', 992, 804],
    ['/kategorie/sweets', 768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    const positions = await page.locator('#restaurants [data-spot-card]').evaluateAll(cards =>
      cards.map(card => Math.round(card.getBoundingClientRect().left)));
    const columns = positions.slice(0, 3);
    expect(new Set(columns).size).toBe(3);
    expect(positions.every((x, index) => x === columns[index % 3])).toBe(true);
  }
});

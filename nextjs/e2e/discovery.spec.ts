import { expect, placeholderSanityPhotos, test } from './test';
import AxeBuilder from '@axe-core/playwright';

for (const route of [
  '/bezirk',
  '/kategorie',
  '/bezirk/schoeneberg',
  '/bezirk/mitte',
  '/bezirk/charlottenburg',
  '/bezirk/steglitz',
  '/en/bezirk/steglitz',
  '/kategorie/pizza',
  '/en/bezirk',
  '/en/kategorie/pizza',
]) {
  test(`${route}: responsive content, metadata and accessibility`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.locator('body').evaluate((body) => body.scrollWidth <= innerWidth + 1)).toBe(
      true
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://www.eatthisdot.com${route}`
    );
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0);
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))
    ).toEqual([]);
    await page.screenshot({
      path: `/tmp/eat-this-kiez-qa/${test.info().project.name}-${route.replaceAll('/', '-')}.png`,
    });
  });
}

test('restaurant links categories and lays out district recommendations by viewport', async ({ page, isMobile }) => {
  await page.goto('/restaurant/bar-basta');
  const end = page.getByRole('region', { name: /^Mehr in / });
  await end.scrollIntoViewIfNeeded();
  await expect.poll(() => end.locator('img').evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
  const categories = page.getByRole('navigation', { name: 'Kategorien dieses Spots' });
  await expect(categories.locator('a[href^="/kategorie/"]')).toHaveCount(3);
  const links = end.locator('a[href^="/restaurant/"]');
  await expect(links).toHaveCount(4);
  for (const link of await links.all()) {
    await expect(link.locator('.et-label')).toHaveCount(0);
    await expect(link).not.toContainText(/\d+\s+Must Eats?\b/i);
    await expect(link).not.toContainText(/\d+\s*(km|m)\b/i);
    await expect(link.getByRole('img', { name: 'Must-Eat-Karte' })).toBeVisible();
  }
  await expect(links.locator('h3')).toHaveCount(4);
  await expect(links.locator('h3').first()).toHaveCSS('text-align', 'left');
  expect(await links.evaluateAll(cards => cards.every(card => {
    const photo = card.querySelector(':scope > img');
    return card.querySelector('img[src*="card-back"]') !== null
      && !card.querySelector('.et-label')
      && card.scrollWidth <= card.clientWidth + 1
      && photo !== null && Math.abs(photo.clientWidth - card.clientWidth) <= 1;
  }))).toBe(true);
  const rows = await links.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
  const columns = isMobile ? 1 : 2;
  for (let i = columns; i < rows.length; i++) {
    expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - columns].bottom);
  }
  if (!isMobile) {
    expect(rows[1].top).toBeCloseTo(rows[0].top);
    expect(rows[1].left).toBeGreaterThan(rows[0].right);
  }
  if (!isMobile) {
    const spot = end.locator('a[href^="/restaurant/"]').first();
    await spot.hover();
    expect(await spot.evaluate((node) => getComputedStyle(node).textDecorationLine)).toBe('none');
  }
  const result = await new AxeBuilder({ page })
    .include('section[aria-labelledby="discovery-next"]')
    .analyze();
  expect(result.violations).toEqual([]);
  await page.screenshot({
    path: `/tmp/eat-this-kiez-qa/${test.info().project.name}-restaurant-end.png`,
  });
});

test('district recommendations have equal heights with wrapped spot names', async ({ page, isMobile }) => {
  await page.goto('/restaurant/oka-onigiri');
  const spots = page.locator('[aria-labelledby="discovery-next"] [data-spot-card]');
  await expect(spots).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 467] : [900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await spots.evaluateAll(links => links.map(link => ({
      height: link.clientHeight,
      nameHeight: link.querySelector('h3')!.clientHeight,
      fits: link.scrollHeight <= link.clientHeight + 1 && link.scrollWidth <= link.clientWidth + 1,
    })));
    expect(new Set(dimensions.map(d => d.nameHeight)).size).toBeGreaterThan(1);
    expect(new Set(dimensions.map(d => d.height)).size).toBe(1);
    expect(dimensions.every(d => d.fits)).toBe(true);
  }
});

test('district recommendations keep long words clear of the card', async ({ page, isMobile }) => {
  await page.goto('/restaurant/jules-geisberg');
  const title = page.getByRole('heading', { name: 'Schüsseldienst', exact: true });
  await title.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 390, 594] : [1440]) {
    await page.setViewportSize({ width, height: 804 });
    expect(await title.evaluate(node => {
      const word = document.createRange();
      word.setStart(node.firstChild!, 0);
      word.setEnd(node.firstChild!, 'Schüsseldienst'.length);
      const card = node.closest('a')!.querySelector('img[src*="card-back"]')!;
      return word.getClientRects().length === 1 &&
        word.getBoundingClientRect().right < card.getBoundingClientRect().left;
    }), `Name at ${width}px`).toBe(true);
  }
});

for (const path of ['/bezirk/charlottenburg', '/restaurant/893-ryotei', '/news/restaurants-kantstrasse']) {
  test(`Berlin map keeps the title and action left of the artwork on ${path}`, async ({ page, isMobile }) => {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const link = page.locator('.et-district-map a');
    await expect(link.getByText('Berlin', { exact: true })).toBeVisible();
    await expect(link.locator('.et-btn')).toHaveText(path.startsWith('/bezirk/') ? 'Alle Bezirke' : 'Map öffnen');
    for (const width of isMobile ? [320, 441] : [992, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const graphic = await link.locator('svg').boundingBox();
      for (const item of [link.getByText('Berlin', { exact: true }), link.locator('.et-btn')]) {
        const bounds = await item.boundingBox();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThan(graphic!.x);
        expect(bounds!.y + bounds!.height / 2).toBeGreaterThan(graphic!.y);
        expect(bounds!.y + bounds!.height / 2).toBeLessThan(graphic!.y + graphic!.height);
      }
      expect(graphic!.x + graphic!.width).toBeLessThanOrEqual(width);
    }
  });
}

test('320px phone keeps district labels and restaurant recommendations within their space', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Narrow phone layout');
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/bezirk/charlottenburg');
  await page.evaluate(() => document.fonts.ready);
  const next = page.getByRole('navigation', { name: 'Zur Berlin-Karte', exact: true });
  const labelsFit = await next.getByRole('link').evaluateAll((links) => links.every((link) => {
    const bounds = link.getBoundingClientRect();
    return link.scrollWidth <= link.clientWidth + 1 && bounds.left >= 0 && bounds.right <= innerWidth;
  }));
  expect(labelsFit).toBe(true);
  await page.goto('/restaurant/bar-basta');
  const end = page.getByRole('region', { name: /^Mehr in / });
  await end.scrollIntoViewIfNeeded();
  await expect.poll(() => end.locator('img').evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
  expect(await page.locator('body').evaluate((body) => body.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: '/tmp/eat-this-kiez-qa/narrow-recommendations.png' });
});

test('Charlottenburg title, editorial cards, illustrated directory and next districts', async ({ page, isMobile }) => {
  await page.goto('/bezirk/charlottenburg');
  await page.evaluate(() => document.fonts.ready);
  const title = page.locator('h1');
  expect(await title.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  const cards = page.locator('#restaurants article');
  if (!isMobile) {
    const first = await cards.nth(0).boundingBox();
    const second = await cards.nth(1).boundingBox();
    const third = await cards.nth(2).boundingBox();
    expect(Math.abs(first!.y - second!.y)).toBeLessThan(2);
    expect(first!.width).toBeCloseTo(second!.width, 0);
    const photo = (await cards.first().locator('[data-spot-photo]').boundingBox())!;
    expect(photo.height / photo.width).toBeCloseTo(3 / 4, 1);
    expect(third!.x).toBeGreaterThan(second!.x);
    expect(third!.y).toBeCloseTo(second!.y, 0);
  }
  await expect(cards.locator('details')).toHaveCount(0);
  await expect(page.locator('[data-favorite]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Eat This Favorites', exact: true })).toBeVisible();
  await cards.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `/tmp/eat-this-kiez-qa/${test.info().project.name}-compact-spots.png` });
  const directory = page.getByRole('region', { name: 'Weitere Spots in Charlottenburg', exact: true });
  await expect(directory.getByRole('heading', { name: 'Weitere Spots in Charlottenburg' })).toBeVisible();
  expect(await directory.locator('img').count()).toBeGreaterThan(3);
  await directory.locator('[data-spot-card]').first().scrollIntoViewIfNeeded();
  await expect.poll(() => directory.locator('img').first().evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: `/tmp/eat-this-kiez-qa/${test.info().project.name}-directory.png` });
  const next = page.getByRole('navigation', { name: 'Zur Berlin-Karte', exact: true });
  await next.scrollIntoViewIfNeeded();
  const overview = next.getByRole('link', { name: 'Berlin Alle Bezirke' });
  await expect(overview).toHaveAttribute('href', '/bezirk');
  const map = overview.locator('[data-map-view="return"]');
  await expect(map.locator('[data-active]')).toHaveAttribute('data-map-area', 'charlottenburg');
  const button = await overview.getByText('Alle Bezirke').boundingBox();
  const graphic = await map.boundingBox();
  expect(button!.x + button!.width).toBeLessThan(graphic!.x);
  await page.screenshot({ path: `/tmp/eat-this-kiez-qa/${test.info().project.name}-district-links.png` });
  await next.getByRole('link').click();
  await expect(page).toHaveURL(/\/bezirk$/);
});

test('rubric navigation and spot links survive without JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    extraHTTPHeaders: { DNT: '1' },
  });
  await placeholderSanityPhotos(context);
  const page = await context.newPage();
  try {
    await page.goto(`${baseURL}/en/kategorie`);
    await page
      .getByRole('navigation', { name: 'All categories' })
      .getByRole('link', { name: 'Pizza', exact: true })
      .click();
    await expect(page).toHaveURL(/\/en\/kategorie\/pizza$/);
    await expect(page.locator('h1')).toContainText('Pizza');
    expect(await page.locator('a[href^="/en/restaurant/"]').count()).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});


test('district keyboard links, map intent and complete unfiltered directory', async ({ page }) => {
  await page.goto('/bezirk');
  const choice = page.getByRole('navigation', { name: 'Alle Bezirke', exact: true })
    .getByRole('link', { name: 'Steglitz', exact: true });
  await choice.focus();
  await expect(choice).toBeFocused();
  expect(await choice.evaluate((node) => getComputedStyle(node).strokeWidth)).toBe('3px');
  await choice.press('Enter');
  await expect(page).toHaveURL(/\/bezirk\/steglitz$/);
  await expect(page).toHaveURL(/\/bezirk\/steglitz$/);
  await expect(page.getByRole('link', { name: 'Auf der Map', exact: true })).toHaveCount(0);
  await expect(page.locator('[data-district-header]')).not.toContainText('Stand ');
  const displayed = await page.locator('main a[href^="/restaurant/"]').evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname));
  const schema = await page.locator('#schema-bezirk-steglitz').textContent();
  const graph = JSON.parse(schema!)['@graph'];
  const list = graph.find((node: { '@type': string }) => node['@type'] === 'ItemList');
  expect(displayed).toEqual(list.itemListElement.map((entry: { item: { url: string } }) => new URL(entry.item.url).pathname));
});

test('district overview and restaurant links survive without JavaScript', async ({ browser, baseURL, isMobile }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: isMobile ? 375 : 1440, height: 900 }, extraHTTPHeaders: { DNT: '1' } });
  await placeholderSanityPhotos(context);
  const page = await context.newPage();
  try {
    await page.goto(`${baseURL}/en/bezirk`);
    await expect(page.getByRole('navigation', { name: 'District list' })
      .getByRole('link', { name: /^Steglitz \d+ Spots?/ })).toBeVisible();
    await page.getByRole('navigation', { name: 'All districts', exact: true })
      .getByRole('link', { name: 'Steglitz', exact: true }).press('Enter');
    await expect(page).toHaveURL(/\/en\/bezirk\/steglitz$/);
    await expect(page.locator('h1')).toContainText('Steglitz');
    expect(await page.locator('#restaurants a[href^="/en/restaurant/"]').count()).toBeGreaterThan(0);
    const back = page.getByRole('navigation', { name: 'Back to the Berlin map', exact: true }).getByRole('link');
    await expect(back).toHaveAttribute('href', '/en/bezirk');
    await expect(back).toHaveAccessibleName('Berlin All districts');
    await expect(back.locator('[data-active]')).toHaveAttribute('data-map-area', 'steglitz');
    await back.click();
    await expect(page).toHaveURL(/\/en\/bezirk$/);
  } finally { await context.close(); }
});

import { expect, placeholderSanityPhotos, test } from './test';
import AxeBuilder from '@axe-core/playwright';

for (const prefix of ['', '/en']) {
  test(`${prefix} links both districts and lunch stories in both directions`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: prefix ? 'reduce' : 'no-preference' });
    for (const [hub, article] of [
      ['/bezirk/charlottenburg', 'restaurants-kantstrasse'],
      ['/bezirk/neukoelln', 'reuterkiez-essen-neukoelln'],
      ['/kategorie/lunch', 'schuesseldienst-schoeneberg'],
      ['/kategorie/lunch', 'kitten-deli-berlin-hummus-sabich'],
    ]) {
      const path = `${prefix}/news/${article}`;
      await page.goto(prefix + hub);
      await expect(page.locator(`main a[href="${path}"]`).first()).toBeVisible();
      await page.goto(path);
      await expect(page.locator(`article a[href="${prefix}${hub}"]`).first()).toBeVisible();
    }
  });

  test(`${prefix}/map keeps a clean canonical for restaurant deep links`, async ({ page }) => {
    await page.goto(`${prefix}/map?r=trattoria-breda`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href', `https://www.eatthisdot.com${prefix}/map`
    );
  });
}

for (const route of [
  '/kategorie/lunch',
  '/en/kategorie/lunch',
  '/bezirk/neukoelln',
  '/en/bezirk/neukoelln',
  '/en/bezirk/charlottenburg',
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

test('restaurant shows two pizza picks and a compact district list before the map', async ({ page, isMobile }) => {
  await page.goto('/restaurant/al-catzone-pizzeria');
  const category = page.getByRole('region', { name: 'Noch mehr Pizza' });
  const featured = category.locator('[data-spot-variant="featured"]');
  await expect(featured).toHaveCount(2);
  await expect(featured.locator('h3 a.et-label')).toHaveText(['Gazzo', 'Mater']);
  await expect(featured.getByRole('button', { name: /merken$/ })).toHaveCount(0);
  await expect(category.locator('[aria-controls]')).toHaveCount(0);
  await expect(category.getByRole('link', { name: 'Alle Pizza-Spots' })).toHaveAttribute('href', '/kategorie/pizza');
  await expect(page.locator('#magazin a')).toHaveAttribute('href', '/news/beste-pizzerien-berlin');
  const end = page.getByRole('region', { name: 'Entdecke Kreuzberg' });
  const district = end.locator('[data-spot-variant="nearby"]');
  await expect(district).toHaveCount(3);
  await expect(district.locator('h3 a')).toHaveCount(3);
  await expect(district.getByRole('button')).toHaveCount(0);
  await expect(district.locator('img[src*="card-back"], em')).toHaveCount(0);
  await expect(end.getByRole('link', { name: 'Alle Spots in Kreuzberg' })).toHaveAttribute('href', '/bezirk/kreuzberg');
  await expect(page.locator('.et-district-map a')).toHaveAttribute('href', '/map?bezirk=kreuzberg');
  await page.evaluate(() => document.fonts.ready);
  const [first, second] = await featured.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
  if (isMobile) expect(second.top).toBeGreaterThan(first.bottom);
  else {
    expect(second.top).toBeCloseTo(first.top);
    expect(second.left).toBeGreaterThan(first.right);
  }
  await end.scrollIntoViewIfNeeded();
  await expect.poll(() => district.locator('[data-spot-photo] img').evaluateAll(imgs =>
    imgs.every(img => (img as HTMLImageElement).naturalWidth > 0)
  )).toBe(true);
  const result = await new AxeBuilder({ page })
    .include('#kategorien').include('#magazin').include('section[aria-labelledby="discovery-next"]')
    .analyze();
  expect(result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
  const link = district.first().locator('h3 a');
  const href = await link.getAttribute('href');
  await district.first().click({ position: { x: 55, y: 58 } });
  await expect(page).toHaveURL(href!);
});

test('district recommendations use equal photos and keep long labels inside the image', async ({ page, isMobile }) => {
  await page.goto('/restaurant/imren-grill');
  const end = page.getByRole('region', { name: 'Entdecke Neukölln' });
  const spots = end.locator('[data-spot-card]');
  await expect(spots).toHaveCount(3);
  await expect(spots.locator('button, p, em')).toHaveCount(0);
  await expect(spots.locator('[data-spot-photo] img')).toHaveCount(3);
  await expect(spots.locator('h3 a.et-label')).toHaveCount(3);
  await expect(spots.getByRole('link', { name: 'Knödelwirtschaft SÜD' })).toBeVisible();
  await expect(spots.locator('.et-label-paper')).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 390, 430] : [768, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const boxes = await spots.evaluateAll(items => items.map(item => {
      const photo = item.querySelector('img')!.getBoundingClientRect();
      const labels = Array.from(item.querySelectorAll('.et-label'), label => label.getBoundingClientRect());
      return {
        width: Math.round(photo.width), height: Math.round(photo.height), y: photo.y,
        fits: labels.every(label => label.left >= photo.left && label.right <= photo.right &&
          label.top >= photo.top && label.bottom <= photo.bottom),
      };
    }));
    expect(boxes.every(box => box.fits && Math.abs(box.width - boxes[0].width) <= 1 && box.height === boxes[0].height)).toBe(true);
    expect(new Set(boxes.map(box => box.y)).size).toBe(isMobile ? 3 : 1);
  }
});

test('Gazzo links to Imren Grill in the district and shows the magazine stories', async ({ page }) => {
  await page.goto('/restaurant/gazzo');
  const end = page.getByRole('region', { name: 'Entdecke Neukölln' });
  const neighbour = end.getByRole('link', { name: 'Imren Grill' });
  await expect(neighbour).toHaveAttribute('href', '/restaurant/imren-grill');
  const magazine = page.locator('#magazin');
  await expect(magazine).toHaveCSS('background-color', 'rgb(242, 241, 239)');
  const stories = magazine.locator('a');
  await expect(stories.first()).toBeVisible();
  expect(await stories.count()).toBeLessThanOrEqual(2);
  for (const story of await stories.all()) {
    await expect(story.locator('strong')).toBeVisible();
    await expect(story.locator('time')).toBeVisible();
  }
});

for (const path of ['/bezirk/charlottenburg', '/restaurant/893-ryotei', '/news/gazzo-pizza-neukoelln']) {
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
  const end = page.getByRole('region', { name: /^Entdecke / });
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
  const favorites = page.getByRole('heading', { name: 'Eat This Favorites', exact: true });
  if (isMobile) {
    await expect(favorites).toHaveCSS('clip-path', 'inset(50%)');
    const mapButton = (await page.locator('[data-district-header] .et-btn').boundingBox())!;
    const first = (await cards.first().boundingBox())!;
    expect(first.y - mapButton.y - mapButton.height).toBeCloseTo(28, 0);
  } else {
    await expect(favorites).toHaveCSS('clip-path', 'none');
    await expect(favorites).toBeVisible();
  }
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

import { expect, placeholderSanityPhotos, test } from './test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const nodes = record.type === 'attributes' ? [record.target] : [...record.addedNodes];
        for (const node of nodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.hasAttribute('data-spot-transition')) document.documentElement.dataset.observedSpotOverlay = 'true';
          if (node.hasAttribute('data-spot-arrival')) document.documentElement.dataset.observedSpotArriving = 'true';
        }
      }
    });
    observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-spot-transition', 'data-spot-arrival'] });
  });
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`category recommendation photos open their own spot (${motion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const index of [0, 1]) {
      await page.goto('/kategorie/sweets');
      // Ein Spot ohne Foto zeigt nur seinen Anfangsbuchstaben; geprüft wird der
      // Weg über ein Foto.
      const card = page.locator('[data-spot-card]')
        .filter({ has: page.locator('[data-spot-photo] img') })
        .nth(index);
      const path = (await card.locator('h3 a').getAttribute('href'))!;
      const photo = card.locator('[data-spot-photo] img').first();
      await card.scrollIntoViewIfNeeded();
      await expect.poll(() => photo.evaluate(node => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0)).toBe(true);
      const box = (await photo.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator('[data-spot-hero]')).toBeVisible();
      if (motion === 'no-preference') {
        await expect(page.locator('html')).toHaveAttribute('data-observed-spot-arriving', 'true');
      } else {
        await expect(page.locator('html')).not.toHaveAttribute('data-observed-spot-arriving');
      }
      await expect(page.locator('[data-spot-transition]')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
}

test('district recommendation and directory photos all enter their own spot', async ({ page }) => {
  for (const selector of ['[data-spot-card]', 'directory']) {
    await page.goto('/bezirk/schoeneberg');
    const scope = selector === 'directory'
      ? page.getByRole('region', { name: 'Weitere Spots in Schöneberg', exact: true })
      : page;
    // Spots ohne freigegebenes Foto zeigen nur ihre Initiale.
    const card = scope.locator('[data-spot-card]').filter({ has: page.locator('[data-spot-photo] img') }).first();
    const link = card.locator('h3 a');
    const path = (await link.getAttribute('href'))!;
    const photo = card.locator('[data-spot-photo] img').first();
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate(node => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0)).toBe(true);
    // Click the image centre, including the stretched link on a recommendation.
    const bounds = (await photo.boundingBox())!;
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator('html')).toHaveAttribute('data-observed-spot-arriving', 'true');
    await expect(page.locator('[data-spot-transition]')).toHaveCount(0);
  }
});

test('brand description, recommendations, accessible image links and English navigation', async ({ page }) => {
  await page.goto('/kategorie/sweets');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { name: /Favorites/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Handverlesene/ })).toHaveCount(0);
  const description = page.locator('main > header p').first();
  expect(await description.evaluate(node => getComputedStyle(node).fontFamily)).toContain('neue-haas-grotesk');
  expect(await page.locator('body').evaluate(node => node.scrollWidth <= innerWidth + 1)).toBe(true);
  await expect(page.locator('main > header figure a')).toHaveCount(0);
  const result = await new AxeBuilder({ page }).include('main > header').analyze();
  expect(result.violations).toEqual([]);
  await page.screenshot({ path: `/tmp/eat-this-spot-after-${test.info().project.name}.png` });
  await page.goto('/en/kategorie/sweets');
  await expect(page.getByRole('heading', { name: /Favorites/ })).toBeVisible();
  const link = page.locator('[data-spot-card] h3 a').nth(1);
  await link.scrollIntoViewIfNeeded();
  const href = (await link.getAttribute('href'))!;
  expect(href).toMatch(/^\/en\/restaurant\//);
  await link.focus();
  expect(await link.evaluate(node => getComputedStyle(node, '::after').outlineStyle)).toBe('solid');
  await link.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${href}$`));
});

test('changing reduced motion leaves the destination fully visible', async ({ page }) => {
  await page.goto('/kategorie/sweets');
  const card = page.locator('[data-spot-card]').filter({ has: page.locator('[data-spot-photo] img') }).first();
  const photo = card.locator('[data-spot-photo] img').first();
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate(node => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0)).toBe(true);
  const link = card.locator('h3 a');
  const href = await link.getAttribute('href');
  expect(href).toMatch(/^\/restaurant\/[^/]+$/);
  const destination = new URL(href!, page.url()).href;
  await link.click();
  await expect(page).toHaveURL(destination);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('main')).not.toHaveAttribute('data-spot-arrival');
  await expect(page.locator('main')).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-spot-transition]')).toHaveCount(0);
  await expect(page).toHaveURL(destination);
});

test('category recommendations navigate without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, extraHTTPHeaders: { DNT: '1' } });
  await placeholderSanityPhotos(context);
  try {
    const page = await context.newPage();
    // Link navigation must remain usable while unrelated images are loading.
    await page.goto(`${baseURL}/kategorie/sweets`, { waitUntil: 'domcontentloaded' });
    const link = page.locator('[data-spot-card] h3 a').nth(1);
    await expect(link).toHaveAttribute('href', /^\/restaurant\/[^/]+$/);
    const href = (await link.getAttribute('href'))!;
    const name = (await link.textContent())!.trim();
    await link.click({ noWaitAfter: true });
    await page.waitForURL(new URL(href, baseURL).href, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  } finally { await context.close(); }
});

test('desktop section headings stand apart from the directory and magazine titles', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop typography');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/kategorie/lunch');
  await expect(page.locator('#category-title')).toHaveCSS('font-size', '204.8px');
  const headings = page.locator('main > section > h2, main > nav > h2');
  await expect(page.locator('#more-categories')).toBeVisible();
  expect(await headings.count()).toBeGreaterThanOrEqual(4);
  for (const heading of await headings.all()) {
    await expect(heading).toHaveCSS('font-size', '56px');
  }
  const dot = await page.locator('#more-spots-title').evaluate(title => getComputedStyle(title, '::after').width);
  expect(parseFloat(dot)).toBeGreaterThan(0);
  const items = page.locator('#alle h3, #more-issues + ul strong');
  const sizes = await items.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fontSize));
  expect([...new Set(sizes)]).toEqual(['30px']);
});

test('category headings keep the dot on the baseline and spot grids stay uniform', async ({ page }) => {
  for (const slug of ['lunch', 'sweets', 'pizza', 'drinks']) {
    await page.goto(`/kategorie/${slug}`);
    await page.evaluate(() => document.fonts.ready);
    const lines = await page.locator('#category-title').evaluate(title =>
      title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight));
    expect(lines, slug).toBeCloseTo(1, 1);
    for (const section of ['#restaurants', '#alle']) {
      const sizes = await page.locator(`${section} [data-spot-variant]`).evaluateAll(cards =>
        cards.map(card => {
          const { width, height } = card.getBoundingClientRect();
          const name = card.querySelector('h3')!.getBoundingClientRect();
          const description = card.querySelector('p')?.getBoundingClientRect();
          return { width, height, overlap: description && description.top < name.bottom };
        }));
      expect(sizes.length, slug).toBeGreaterThan(0);
      expect(sizes.some(size => size.overlap), slug).toBe(false);
      expect(sizes.every(size => Math.abs(size.width - sizes[0].width) < 1), slug).toBe(true);
      if (section === '#restaurants' && page.viewportSize()!.width >= 900) {
        expect(sizes.every(size => Math.abs(size.height - sizes[0].height) < 1), slug).toBe(true);
      }
    }
  }
});

test('further categories show four illustrated packs with keyboard navigation', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (isMobile) await page.setViewportSize({ width: 320, height: 850 });
  await page.goto('/kategorie/sweets');
  const categories = page.getByRole('navigation', { name: 'Oder doch …?', exact: true });
  await categories.scrollIntoViewIfNeeded();
  await expect(categories.getByRole('link')).toHaveCount(4);
  await expect(categories.locator('img')).toHaveCount(4);
  const items = categories.getByRole('listitem');
  await expect(items).toHaveCount(4);
  for (const tile of await items.all()) {
    await expect(tile).toContainText(/\d+ Spots?$/);
    await expect(tile.locator('img')).toHaveAttribute('loading', 'lazy');
    expect(await tile.evaluate(el => {
      const row = el.getBoundingClientRect();
      const label = el.querySelector('a > span:last-child')!.getBoundingClientRect();
      const image = el.querySelector('img')!.getBoundingClientRect();
      return label.right < image.left && image.bottom <= row.bottom + 1
        && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
    })).toBe(true);
  }
  const lines = await items.evaluateAll(tiles => new Set(tiles.map(tile => tile.getBoundingClientRect().top)).size);
  expect(lines).toBe(isMobile ? 4 : 2);
  await expect(categories.locator('a[href="/kategorie/sweets"]')).toHaveCount(0);
  expect(await categories.getByRole('link').evaluateAll(links => links.every(link => link.scrollWidth <= link.clientWidth + 1))).toBe(true);
  const breakfast = categories.getByRole('link', { name: 'Frühstück', exact: true });
  await breakfast.focus();
  expect(await breakfast.evaluate(node => getComputedStyle(node, '::after').outlineStyle)).toBe('solid');
  await breakfast.press('Enter');
  await expect(page).toHaveURL(/\/kategorie\/breakfast$/);
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`category grid, favorites, guides and booster (${motion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(() => {
      new MutationObserver(records => {
        if (records.some(record => record.target instanceof HTMLElement && record.target.hasAttribute('data-discovery-pack') && record.target.style.transform)) {
          document.documentElement.dataset.observedPackMotion = 'true';
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
    });
    await page.goto('/kategorie/sweets');
    await page.evaluate(() => document.fonts.ready);
    const cards = page.locator('[data-spot-card]:visible');
    if (!isMobile) {
      const rows = await page.locator('#restaurants [data-spot-card]').evaluateAll(nodes => {
        const tops = nodes.map(node => Math.round(node.getBoundingClientRect().top));
        return [...new Set(tops)].map(y => tops.filter(top => top === y).length);
      });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.slice(0, -1).every(count => count === 3)).toBe(true);
      expect(rows.at(-1)).toBeLessThanOrEqual(3);
      await expect(page.getByText('Kuratiert von', { exact: true })).toHaveCount(0);
      await expect(cards.locator('[data-favorite]')).toHaveCount(0);
    }
    await expect(cards.locator('details')).toHaveCount(0);
    await expect(cards.locator('[data-favorite]')).toHaveCount(0);
    const booster = page.locator('[data-discovery-pack]');
    await booster.scrollIntoViewIfNeeded();
    await expect(booster.locator('img')).toBeVisible();
    await expect.poll(() => booster.evaluate(node => getComputedStyle(node).transform)).toBe('none');
    if (motion === 'no-preference') await expect(page.locator('html')).toHaveAttribute('data-observed-pack-motion', 'true');
    else await expect(page.locator('html')).not.toHaveAttribute('data-observed-pack-motion');
    if (motion === 'reduce') {
      expect(await booster.locator('img').evaluate(node => parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThanOrEqual(0.001);
    }
    const guides = page.getByRole('region', { name: 'Magazin', exact: true });
    await guides.scrollIntoViewIfNeeded();
    await expect(guides.locator('a[href^="/news/"]')).toHaveCount(3);
    await expect(guides.getByRole('link', {name: 'Zum Magazin'})).toHaveAttribute('href', '/news');
    await page.screenshot({ path: `/tmp/eat-this-magazine-${test.info().project.name}-${motion}.png` });
    const guide = guides.getByRole('link').first();
    const href = (await guide.getAttribute('href'))!;
    await guide.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  });
}

test('category gallery opens the full directory and keeps the selected category on the map', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/kategorie');
  const gallery = page.getByRole('navigation', { name: 'Alle Kategorien', exact: true });
  await expect(gallery.getByRole('link')).toHaveCount(9);
  const sweets = gallery.getByRole('link', { name: 'Süßes', exact: true });
  if (isMobile) await sweets.tap();
  else await sweets.click();
  await expect(page).toHaveURL(/\/kategorie\/sweets$/);
  await expect(page.locator('#category-title')).toHaveText('Süßes in Berlin');
  await expect(page.locator('main > header img')).toHaveCount(0);
  await expect(page.locator('main > header p')).not.toHaveText(/^Süßes in Berlin/);
  const directory = page.locator('section#alle');
  await expect(directory).toBeVisible();
  const directoryLinks = directory.locator('a[href*="/restaurant/"]');
  expect(await directoryLinks.count()).toBeGreaterThan(0);
  await expect(directoryLinks.first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Die Spots entdecken', exact: true })).toHaveCount(0);
  await expect(page.locator('main > header a[href*="/map"]')).toHaveAttribute('href', '/map?cat=sweets');
  await expect(page.locator('[data-filtered]')).toHaveCount(0);
  const guides = page.getByRole('region', { name: 'Magazin', exact: true });
  // Nach der Winterpause kann die Kategorie wieder ausschließlich offene Spots haben.
  const paused = page.locator('#paused-spots');
  if (await paused.count()) {
    await expect(paused.getByRole('heading', { name: 'Vorübergehend geschlossen' })).toBeVisible();
    await expect(paused.locator('details, button')).toHaveCount(0);
    const cards = paused.locator('[data-spot-variant="directory"]');
    await expect(cards.first()).toBeVisible();
    for (const card of await cards.all()) {
      await expect(card.locator('h3 a[href*="/restaurant/"]')).toBeVisible();
      if (await card.getAttribute('data-media') !== null) {
        await expect(card.locator('[data-spot-photo] img')).toBeVisible();
      }
    }
  }
  const hrefs = await page.locator(':is(#restaurants, #alle) [data-spot-card] h3 a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
  expect(new Set(hrefs).size).toBe(hrefs.length);
  const jsonLd = JSON.parse((await page.locator('#schema-kategorie-sweets').textContent())!);
  const list = jsonLd['@graph'].find((node: { '@type': string }) => node['@type'] === 'ItemList');
  expect(list.itemListElement.map((entry: {item: {url: string}}) => new URL(entry.item.url).pathname)).toEqual(hrefs);
  await expect(guides).toBeVisible();
});

test('category directory stays open and navigates without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, extraHTTPHeaders: { DNT: '1' } });
  await placeholderSanityPhotos(context);
  try {
    const page = await context.newPage();
    await page.goto(`${baseURL}/en/kategorie/sweets`, { waitUntil: 'domcontentloaded' });
    const directory = page.locator('section#alle');
    await expect(directory).toBeVisible();
    const link = directory.locator('a[href*="/restaurant/"]').first();
    const href = (await link.getAttribute('href'))!;
    expect(href).toMatch(/^\/en\/restaurant\//);
    await link.click({ noWaitAfter: true });
    await page.waitForURL(new RegExp(`${href}$`), { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main h1')).toBeVisible();
  } finally { await context.close(); }
});

test('breakfast opens the real spot page without overlays, fading or photo scaling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/kategorie/breakfast');
  const card = page.locator('[data-spot-card]').first();
  const photo = card.locator('[data-spot-photo] img');
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  const href = (await card.locator('h3 a').getAttribute('href'))!;
  await card.locator('h3 a').click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator('[data-spot-transition]')).toHaveCount(0);
  await expect(page.locator('[data-spot-hero]')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-observed-spot-arriving', 'true');
  await expect(page.locator('html')).not.toHaveAttribute('data-observed-spot-overlay');
  await expect(page.locator('main')).toHaveCSS('opacity', '1');
  await expect(page.locator('main')).not.toHaveAttribute('data-spot-arrival');
  await page.screenshot({ path: `/tmp/eat-this-soft-arrival-${test.info().project.name}.png` });
  await page.goBack();
  await expect(page).toHaveURL(/\/kategorie\/breakfast$/);
  await expect(page.locator('[data-spot-transition]')).toHaveCount(0);
});

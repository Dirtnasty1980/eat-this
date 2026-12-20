import { expect, test } from './test';

for (const theme of ['light', 'dark'] as const) {
  test(`article spot links and clean catalogue surface (${theme})`, async ({ page }, info) => {
    const english = theme === 'dark';
    const prefix = english ? '/en' : '';
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(value => {
      localStorage.setItem('et-theme', value);
      Object.defineProperty(navigator, 'share', { value: undefined });
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (url: string) => { document.documentElement.dataset.copiedUrl = url; } },
      });
    }, theme);
    await page.emulateMedia({ reducedMotion: english ? 'reduce' : 'no-preference' });
    await page.goto(`${prefix}/news/essen-trinken-schoeneberg`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toContainText(/Schöneberg/);
    await expect(page).toHaveTitle(/Schöneberg.*eat this\./);
    await page.evaluate(() => document.fonts.ready);
    const progress = page.locator('[data-reading-progress]');
    await expect(progress).toHaveCSS('mask-image', 'none');
    await expect(progress).toHaveCSS('background-image', 'none');
    const fill = await progress.evaluate(element => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = getComputedStyle(element).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    });
    // A neutral grey rather than the red accent, in either theme.
    expect(Math.max(...fill.slice(0, 3)) - Math.min(...fill.slice(0, 3))).toBeLessThan(10);

    await page.goto(`${prefix}/news/restaurants-kantstrasse`);
    const card = page.locator('[data-article-spot]').filter({ has: page.locator('a[href*="/restaurant/"] > img') }).first();
    const spot = card.locator('a[href*="/restaurant/"]');
    await expect(spot).toHaveCount(1);
    await spot.scrollIntoViewIfNeeded();
    await expect(spot).toHaveAccessibleName(/.+/);
    await expect(spot).toHaveAttribute('data-spot-card', '');
    await expect(spot.getByText('Spot.', { exact: true })).toBeVisible();
    await expect(spot.locator('.et-label-title, .et-label-paper, svg')).toHaveCount(0);
    await expect(spot).toHaveCSS('text-decoration-line', 'none');
    await expect.poll(() => spot.locator(':scope > img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect.poll(() => progress.evaluate(element => getComputedStyle(element).clipPath)).not.toBe('inset(0px 100% 0px 0px)');
    expect(await card.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: `/tmp/eat-this-article-paper/spot-${info.project.name}-${theme}.png` });
    await page.keyboard.press('Tab');
    await spot.focus();
    await expect(spot).toHaveCSS('outline-style', 'solid');

    await page.goto(`${prefix}/news/essen-trinken-schoeneberg`);
    const share = page.locator('article button.et-btn');
    await expect(share).toHaveAccessibleName(english ? 'Share' : 'Teilen');
    await share.scrollIntoViewIfNeeded();
    await expect(share).toHaveClass('et-btn');
    await expect(share).toHaveCSS('border-image-source', 'none');
    const box = await share.boundingBox();
    expect(box!.x + box!.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
    await share.click();
    await expect(share).toHaveText(english ? 'Copied' : 'Kopiert');
    await expect(page.locator('html')).toHaveAttribute('data-copied-url', page.url());
    const hub = page.locator('.et-paper-link');
    await expect(hub).toHaveAttribute('href', `${prefix}/bezirk/schoeneberg`);
    await hub.scrollIntoViewIfNeeded();
    await expect(hub).toHaveCSS('background-image', /folded-white/);
    await hub.hover();
    await expect(hub).toHaveCSS('transform', 'none');
    await expect(hub).toHaveCSS('color', 'rgb(255, 255, 255)');
    await page.keyboard.press('Tab');
    await hub.focus();
    await expect(hub).toBeFocused();
    await expect(hub).toHaveCSS('outline-style', 'solid');
    const catalogueButton = hub.locator('.et-btn');
    await expect(catalogueButton).not.toHaveClass(/et-btn-paper/);
    await expect(catalogueButton).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.screenshot({ path: `/tmp/eat-this-article-paper/hub-${info.project.name}-${theme}.png` });
    expect(errors).toEqual([]);
  });
}

test('Kantstraße keeps one photo per asset, separates actions and opens Berlin', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/news/restaurants-kantstrasse');
  const reading = page.locator('[data-article-content]');
  const photos = await reading.locator('img[src*="cdn.sanity.io"]').evaluateAll(nodes =>
    nodes.map(img => new URL((img as HTMLImageElement).src).pathname)
  );
  expect(photos.length).toBeGreaterThan(2);
  expect(new Set(photos).size).toBe(photos.length);
  const ottenthal = reading.locator('[data-article-spot^="ottenthal"]');
  await expect(ottenthal.locator('img')).toHaveCount(0);
  await expect(ottenthal.locator('a .et-label')).toHaveText('Spot.');
  await expect(ottenthal.locator('a')).toHaveAttribute('href', /^\/restaurant\/ottenthal/);
  await expect(reading.locator('figcaption').filter({ hasText: 'Ottenthal' })).toHaveCount(1);

  const comedor = reading.locator('[data-article-spot^="comedor"]');
  const card = comedor.locator('a[href^="/map?me="]');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveAccessibleName('Must Eat bei Comedor ansehen');
  await expect(card.locator('em.et-label-must-eat')).toHaveText('Must Eat.');
  await expect(card.locator('em')).toHaveCSS('font-style', 'italic');
  const front = card.locator('[data-article-card-state] img');
  await expect(front).toHaveCSS('animation-name', /liftCard/);
  const name = comedor.getByText('Comedor', { exact: true });
  const title = await name.boundingBox();
  const fan = await card.locator('[data-article-card-state]').boundingBox();
  const mustEatLabel = (await card.locator('em').boundingBox())!;
  const spotLabel = (await comedor.getByText('Spot.', { exact: true }).boundingBox())!;
  expect(mustEatLabel.y).toBeGreaterThan(fan!.y + fan!.height + 16);
  expect(spotLabel.y).toBeGreaterThan(mustEatLabel.y + mustEatLabel.height);
  expect(title!.y).toBeGreaterThan(spotLabel.y + spotLabel.height);
  const art = await front.boundingBox();
  expect(art!.width).toBeGreaterThan(isMobile ? 144 : 200);
  expect(fan!.x + fan!.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
  await expect(comedor.locator('a[href^="/restaurant/"]')).toHaveCount(1);
  await expect(comedor.locator('[data-spot-card] img[src*="card-back"]')).toHaveCount(0);

  const issues = page.getByRole('heading', { name: 'Weitere Ausgaben' }).locator('..');
  const covers = issues.locator('[data-magazine-cover]');
  await expect(covers).toHaveCount(3);
  await covers.first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (!isMobile) await covers.first().hover();
  await expect(covers.first().locator('[data-issue-preview]')).toBeVisible();
  await expect(issues.locator('[data-sheet]')).toHaveCount(1);
  const boxes = await issues.locator('li').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  expect(boxes.every(box => Math.abs(box.top - boxes[0].top) < 1)).toBe(true);
  expect(boxes[1].left).toBeLessThan(boxes[0].left);
  expect(boxes[2].left).toBeGreaterThan(boxes[0].left);
  const archive = issues.getByRole('link', { name: 'Zum Magazin' });
  await expect(archive).toHaveAttribute('href', '/news');
  expect((await issues.boundingBox())!.height).toBeLessThan(isMobile ? 420 : 580);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(front).toHaveCSS('animation-name', 'none');
  await expect(issues.locator('[data-sheet]')).toHaveCount(0);
  const map = page.locator('.et-district-map');
  await expect(map.locator('[data-active]')).toHaveAttribute('data-map-area', 'charlottenburg');
  await map.getByRole('link', { name: 'Map öffnen' }).click();
  await expect(page).toHaveURL(/\/map$/);
});

test('Donuts shows the pack as the link and centres the Must Eat with space before the spot', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/news/donuts-berlin');
  const group = page.locator('[data-article-spot]').filter({ has: page.locator('.et-label-must-eat') }).first();
  const cover = group.locator('[data-article-card-state]');
  await cover.scrollIntoViewIfNeeded();
  const card = (await cover.boundingBox())!;
  const photo = (await group.locator('a[href^="/restaurant/"] > img').boundingBox())!;
  expect(photo.y - card.y - card.height).toBeGreaterThan(50);
  expect(card.x + card.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
  await expect(cover.locator('img')).toHaveCSS('animation-name', 'none');
  const hub = page.getByRole('link', { name: 'Alle Spots für Süßes in Berlin' });
  await expect(hub).toHaveAttribute('href', '/kategorie/sweets');
  await expect(hub.locator('.et-btn')).toHaveCount(0);
  const pack = hub.locator('img');
  await pack.scrollIntoViewIfNeeded();
  expect((await pack.boundingBox())!.width).toBeGreaterThan(isMobile ? 175 : 230);
  await pack.click();
  await expect(page).toHaveURL(/\/kategorie\/sweets$/);
});

test('article portrait places Kitten Deli between paragraphs and keeps its closing photo', async ({ page }) => {
  await page.goto('/news/kitten-deli-berlin-hummus-sabich');
  const reading = page.locator('[data-article-content]');
  const cards = reading.locator('a[href^="/map?me="]');
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) {
    expect(await card.evaluate(node => [node.previousElementSibling?.tagName, node.nextElementSibling?.tagName])).toEqual(['P', 'P']);
  }
  const spot = reading.locator('[data-article-spot="kitten-deli"]');
  const photo = spot.locator('a[href="/restaurant/kitten-deli"] > img');
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toBeVisible();
  await expect(spot.locator('figcaption')).toHaveCount(0);
  const backs = spot.locator('[data-spot-card] img[src*="card-back"]');
  await expect(backs).toHaveCount(2);
  const [frame, back] = await spot.evaluate(node => {
    const rect = (selector: string) => node.querySelector(selector)!.getBoundingClientRect().toJSON();
    return [rect('[data-spot-card] > img'), rect('img[src*="card-back"]:last-child')];
  });
  expect(back.x).toBeGreaterThan(frame.x + frame.width / 2);
  expect(back.y).toBeLessThan(frame.y + frame.height);
  expect(back.y + back.height).toBeGreaterThan(frame.y + frame.height);
  await expect(reading.locator('figcaption').filter({ hasText: 'Sabich im Kitten Deli.' })).toHaveCount(1);
  const src = (await photo.getAttribute('src'))!.split('?')[0];
  await expect(reading.locator(`img[src^="${src}"]`)).toHaveCount(1);
});

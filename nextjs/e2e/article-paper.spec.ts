import { buildBrandedTitle } from '../lib/seo/metadata-text';
import { expect, test } from './test';

for (const theme of ['light', 'dark'] as const) {
  test(`article spot links and district shortcut (${theme})`, async ({ page }, info) => {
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
    const headline = page.locator('article h1');
    await expect(headline).toContainText(/Schöneberg/);
    await expect(headline).toHaveCSS('text-align', 'center');
    expect(await headline.evaluate(el => getComputedStyle(el, '::after').content)).toBe('none');
    // The image alt carries the localized SEO title before the optional brand suffix.
    const rawTitle = page.locator('meta[property="og:image:alt"]');
    await expect(rawTitle).toHaveAttribute('content', /Schöneberg/);
    await expect(page).toHaveTitle(buildBrandedTitle((await rawTitle.getAttribute('content'))!));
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
    await expect(spot.locator('.et-label:not(.et-label-paper)')).toBeVisible();
    await expect(spot.locator('.et-label-paper')).toBeVisible();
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
    await expect(share).toHaveClass('et-btn et-btn-text');
    await expect(share).toHaveCSS('border-image-source', 'none');
    const hub = page.locator('.et-district-map a[href$="/bezirk/schoeneberg"]');
    await expect(hub).toHaveAccessibleName(english ? 'All spots in Schöneberg' : 'Alle Spots in Schöneberg');
    const box = (await share.boundingBox())!;
    expect(box.x + box.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
    await expect(share.locator('..').locator('a')).toHaveCount(0);
    await expect(page.locator('.et-district-map a[href$="/map?bezirk=schoeneberg"]')).toBeVisible();
    expect((await hub.boundingBox())!.y).toBeGreaterThan((await page.locator('#more-issues').boundingBox())!.y);
    await share.click();
    await expect(share).toHaveText(english ? 'Copied' : 'Kopiert');
    await expect(page.locator('html')).toHaveAttribute('data-copied-url', page.url());
    await expect(hub).toHaveAttribute('href', `${prefix}/bezirk/schoeneberg`);
    await hub.scrollIntoViewIfNeeded();
    await page.keyboard.press('Tab');
    await hub.focus();
    await expect(hub).toBeFocused();
    await expect(hub).toHaveCSS('outline-style', 'solid');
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
  await expect(ottenthal.locator('[data-spot-card] img')).toHaveCount(1);
  await expect(ottenthal.locator('a .et-label:not(.et-label-paper)')).toContainText('Ottenthal');
  await expect(ottenthal.locator('[data-spot-card]')).toHaveAttribute('href', /^\/restaurant\/ottenthal/);
  await expect(ottenthal.locator('figcaption a')).toContainText('Ottenthal');
  await expect(reading.locator('figcaption').filter({ hasText: 'Ottenthal' })).toHaveCount(2);

  const comedor = reading.locator('[data-article-spot^="comedor"]');
  const card = comedor.locator('a[href^="/map?me="]');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveAccessibleName('Must Eat bei Comedor ansehen');
  await expect(comedor.locator('em.et-label-must-eat')).toHaveText('Must Eat.');
  await expect(comedor.locator('em')).toHaveCSS('font-style', 'italic');
  const front = card.locator('[data-article-card-state] img');
  await expect(front).toHaveCSS('animation-name', 'none');
  const label = (await comedor.getByText('Comedor', { exact: true }).boundingBox())!;
  const art = (await front.boundingBox())!;
  expect(art.width).toBeGreaterThanOrEqual(44);
  expect(art.y + art.height).toBeLessThan(label.y);
  await expect(comedor.locator('a[href^="/restaurant/"]')).toHaveCount(1);
  await expect(comedor.locator('[data-spot-card] img[src*="card-back"]')).toHaveCount(0);

  const issues = page.getByRole('heading', { name: 'Weitere Ausgaben' }).locator('..');
  const covers = issues.locator('[data-magazine-cover]');
  await expect(covers).toHaveCount(3);
  await covers.first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (isMobile) {
    await expect(issues.locator('[data-sheet]')).toHaveCount(0);
    await expect(covers.first().locator('[data-issue-preview]')).toBeHidden();
  } else {
    await covers.first().hover();
    await expect(covers.first().locator('[data-issue-preview]')).toBeVisible();
    await expect(issues.locator('[data-sheet]')).toHaveCount(1);
  }
  const rows = issues.locator(':scope > ul > li');
  await expect(rows).toHaveCount(3);
  const boxes = await rows.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  expect(boxes.every(box => Math.abs(box.height - boxes[0].height) < 1)).toBe(true);
  expect(boxes[1].top).toBeCloseTo(boxes[0].bottom, 0);
  expect(boxes[2].top).toBeCloseTo(boxes[1].bottom, 0);
  await expect(rows.locator('time:not([data-magazine-cover] *)')).toHaveCount(3);
  const archive = issues.getByRole('link', { name: 'Zum Magazin' });
  await expect(archive).toHaveAttribute('href', '/news');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(front).toHaveCSS('animation-name', 'none');
  await expect(issues.locator('[data-sheet]')).toHaveCount(0);
  const map = page.locator('.et-district-map');
  await expect(map.locator('[data-active]')).toHaveAttribute('data-map-area', 'charlottenburg');
  await expect(map.locator('a[href="/bezirk/charlottenburg"]')).toBeVisible();
  const open = map.getByRole('link', { name: 'Map öffnen' });
  await expect(open).toHaveAttribute('href', '/map?bezirk=charlottenburg');
  await open.click();
  await expect(page).toHaveURL(url => url.pathname === '/map');
});

test('Donuts shows the pack as the link and keeps the Must Eat inside the upper right of the photo', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/news/donuts-berlin');
  const group = page.locator('[data-article-spot]').filter({ has: page.locator('.et-label-must-eat') }).first();
  const cover = group.locator('[data-article-card-state]');
  await cover.scrollIntoViewIfNeeded();
  const card = (await cover.boundingBox())!;
  const photo = (await group.locator('a[href^="/restaurant/"] > img').boundingBox())!;
  expect(card.x).toBeGreaterThan(photo.x + photo.width / 2);
  expect(card.x + card.width).toBeLessThan(photo.x + photo.width);
  expect(card.y).toBeGreaterThan(photo.y);
  expect(card.width).toBeGreaterThanOrEqual(44);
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

test('Reuterkiez keeps the cover and the Kitten Deli label distinct', async ({ page }) => {
  await page.goto('/news/reuterkiez-essen-neukoelln');
  const cover = page.locator('article > header img').first();
  const photo = page.locator('[data-article-spot="kitten-deli"] [data-spot-card] img');
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toBeVisible();
  expect(new URL((await photo.getAttribute('src'))!).pathname)
    .not.toBe(new URL((await cover.getAttribute('src'))!).pathname);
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
  await expect(backs).toHaveCount(0);
  await expect(spot.locator('.et-label-must-eat')).toHaveCount(0);
  await expect(reading.locator('figcaption').filter({ hasText: 'Sabich im Kitten Deli.' })).toHaveCount(1);
  const src = (await photo.getAttribute('src'))!.split('?')[0];
  await expect(reading.locator(`img[src^="${src}"]`)).toHaveCount(1);
});

test('Mitte uses a single label and separate targets for each Must Eat in a fan', async ({ page, isMobile }) => {
  await page.goto('/news/restaurants-mitte');
  await page.evaluate(() => document.fonts.ready);
  const spots = page.locator('[data-article-spot]');
  await expect(spots).toHaveCount(10);
  for (const width of isMobile ? [320, 430] : [768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await spots.locator('[data-spot-card]').evaluateAll(links =>
      links.map(link => [link.clientWidth, link.clientHeight].join('x'))
    );
    expect(new Set(dimensions).size).toBe(1);
    for (const [slug, count] of [['bar-basta', 3], ['sofi', 2], ['slice-society', 1], ['kolo-coffee', 0]] as const) {
      const spot = page.locator(`[data-article-spot="${slug}"]`);
      await spot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const cards = spot.locator('a[href^="/map?me="]');
      const badge = spot.locator('.et-label-must-eat');
      await expect(cards).toHaveCount(count);
      await expect(badge).toHaveCount(count ? 1 : 0);
      if (!count) continue;
      await expect(badge).toHaveText(count > 1 ? 'Must Eats.' : 'Must Eat.');
      const label = (await spot.locator('[data-spot-card] .et-label').first().boundingBox())!;
      const caption = (await badge.boundingBox())!;
      expect(caption.y + caption.height).toBeLessThan(label.y);
      for (const card of await cards.all()) {
        await expect(card).toHaveAccessibleName(/Must Eat.*ansehen/);
        expect(await card.evaluate(node => {
          const box = node.getBoundingClientRect();
          return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        })).toBe(true);
      }
    }
  }
});

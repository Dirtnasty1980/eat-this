import { expect, test } from './test';

for (const locale of ['de', 'en']) {
  test.describe(`restaurant links without JavaScript (${locale})`, () => {
    test.use({ javaScriptEnabled: false });

    test('keeps the Must Eat picks and links the other category in the profile', async ({ page }) => {
      const prefix = locale === 'de' ? '' : '/en';
      await page.goto(`${prefix}/restaurant/bari`);
      const facts = page.locator('section[aria-labelledby="spot-facts"]');
      const dinner = facts.locator(`a[href="${prefix}/kategorie/dinner"]`);
      await expect(dinner).toBeVisible();
      await expect(page.locator(`main a[href="${prefix}/kategorie/drinks"]`)).toHaveCount(1);
      await expect(page.locator('#kategorien [data-spot-backs]')).toHaveCount(2);
      await dinner.click();
      await expect(page).toHaveURL(`${prefix}/kategorie/dinner`);
    });

    test('menu and File Asto addresses', async ({ page, isMobile }) => {
      await page.setViewportSize({ width: isMobile ? 320 : 1440, height: 900 });
      await page.emulateMedia({ reducedMotion: locale === 'de' ? 'no-preference' : 'reduce' });
      const prefix = locale === 'de' ? '' : '/en';
      await page.goto(`${prefix}/restaurant/coccodrillo`);
      const menu = page.locator('section[aria-labelledby="spot-tip"]').getByRole('link', {
        name: locale === 'de' ? 'Speisekarte' : 'Menu', exact: true,
      });
      await expect(menu).toBeVisible();
      await expect(menu).toHaveAttribute('href', /^https:\/\/menu\.bigmammagroup\.com\/coccodrillo(\?|$)/);
      for (const [from, to] of [['file-asto', 'file-asto-taverna'], ['file-asto-taverna', 'file-asto']]) {
        await page.goto(`${prefix}/restaurant/${from}`);
        const link = page.locator(`section[aria-labelledby="spot-facts"] a[href="${prefix}/restaurant/${to}"]`);
        await expect(link).toBeVisible();
        expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
    });
  });

  test(`restaurant article opens the same spot on our map (${locale})`, async ({ page, isMobile }) => {
    const prefix = locale === 'de' ? '' : '/en';
    if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(`${prefix}/restaurant/gazzo`);
    const article = page.getByRole('article', { name: /Gazzo/i });
    const hero = article.locator('[data-spot-hero]');
    const facts = article.locator('section[aria-labelledby="spot-facts"]');
    await expect(hero).toBeVisible();
    const viewport = await page.evaluate(() => document.documentElement.clientWidth);
    expect(await hero.evaluate(node => node.clientWidth)).toBe(isMobile ? viewport : 960);
    await expect(facts.locator('dl')).toBeVisible();
    await expect(facts.locator('details, button[aria-pressed], .et-btn-text')).toHaveCount(0);
    await expect(article.locator('header .et-btn')).toHaveCount(1);
    const href = `${prefix}/map?r=gazzo`;
    const shortcut = article.locator('header a');
    await expect(shortcut).toHaveAttribute('href', href);
    await expect(facts.locator(`a[href="${href}"]`)).toHaveCount(2);
    const boxes = await facts.locator('.et-btn').evaluateAll(elements =>
      elements.map(element => element.getBoundingClientRect().toJSON())
    );
    expect(boxes.length).toBeGreaterThan(1);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        expect(Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom)).toBeGreaterThanOrEqual(12);
      }
    }
    await shortcut.click();
    const detail = page.getByRole('dialog', { name: /Gazzo/i });
    await expect(detail).toBeVisible();
    await expect(detail.getByRole('button', { name: locale === 'de' ? /^Spot herzen/ : /^Heart this spot/ })).toBeVisible();
  });
}

test('restaurant article aligns its title left, centers the facts and keeps the first photo on its own', async ({ page, isMobile }) => {
  await page.goto('/restaurant/schneeweiss');
  const facts = page.locator('section[aria-labelledby="spot-facts"]');
  await expect(facts.getByRole('heading', { name: 'Öffnungszeiten' })).toBeVisible();
  await expect(facts.getByRole('link', { name: 'Reservieren' })).toHaveClass(/et-btn/);
  const photos = page.locator('article figure img');
  await expect(photos).toHaveCount(2);
  const [first, second] = await photos.evaluateAll(images => images.map(img => img.getBoundingClientRect().toJSON()));
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const photo of [first, second]) {
    expect(photo.left + photo.right).toBeCloseTo(width);
    if (isMobile) expect(photo.width).toBeCloseTo(width);
  }
  if (!isMobile) {
    expect(first.width).toBe(960);
    expect(second.width).toBe(660);
  }
  const text = await page.locator('article > div > p').first().boundingBox();
  expect(text!.y).toBeGreaterThan(first.bottom);
  expect(text!.y + text!.height).toBeLessThan(second.top);
  await expect(page.locator('article h1')).toHaveCSS('text-align', 'left');
  await expect(facts).toHaveCSS('text-align', 'center');
  const discovery = page.getByRole('navigation', { name: 'Berlin-Karte', exact: true });
  const district = discovery.getByRole('link', { name: 'Berlin Map öffnen – Friedrichshain' });
  await expect(district).toHaveAttribute('href', '/map?bezirk=friedrichshain');
  const activeArea = district.locator('svg [data-active]');
  await expect(activeArea).toHaveAttribute('data-map-area', 'friedrichshain');
  // Auch eine fehlende SVG-Datei ließe ein leeres Element mit data-active stehen.
  await expect.poll(() => activeArea.evaluate((shape: SVGGraphicsElement) => shape.getBBox().width)).toBeGreaterThan(0);
  await expect(facts.locator('h2:first-child')).toHaveText('Restaurant Schneeweiß');
  const categories = page.locator('#kategorien');
  const categoryLink = categories.getByRole('link', { name: 'Alle Dinner-Spots' });
  await expect(categoryLink).toHaveAttribute('href', '/kategorie/dinner');
  await expect(categories.locator('[data-spot-variant="featured"]')).toHaveCount(2);
  await expect(page.locator('[data-spot-variant="nearby"] h3 a')).toHaveCount(3);
  const ruled = page.locator('section[aria-labelledby="spot-facts"], article dl > div, .et-district-map a');
  expect(await ruled.evaluateAll(nodes => nodes.every(node => {
    const style = getComputedStyle(node);
    return style.borderTopWidth === '0px' && style.borderBottomWidth === '0px';
  }))).toBe(true);
  await page.emulateMedia({ reducedMotion: isMobile ? 'reduce' : 'no-preference' });
  await categoryLink.click();
  await expect(page).toHaveURL(/\/kategorie\/dinner$/);
  await expect(page.locator('[data-category-pack="dinner"] img')).toBeVisible();
});

test('restaurant article aligns visit hours, credits and sections across viewports', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/restaurant/bar-basta');
  const facts = page.locator('section[aria-labelledby="spot-facts"]');
  await expect(facts.locator('dd span').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const selector of ['dt', 'dd span']) {
    const starts = await facts.locator(selector).evaluateAll(cells =>
      cells.map(cell => Math.round(cell.getBoundingClientRect().left))
    );
    expect(starts.length).toBeGreaterThan(1);
    expect(new Set(starts).size).toBe(1);
  }

  const caption = page.locator('article figcaption').first();
  await expect(caption).toHaveCSS('text-align', 'right');
  expect(await caption.evaluate(node => {
    const photo = node.closest('figure')!.querySelector('img')!;
    return Math.abs(photo.getBoundingClientRect().right - node.getBoundingClientRect().right);
  })).toBeLessThan(1);

  const categories = page.locator('#kategorien');
  const magazines = page.locator('section[aria-labelledby="spot-articles"]');
  await expect(categories.locator('h3 a')).toHaveCount(2);
  await expect(categories.locator('[data-spot-card] button')).toHaveCount(0);
  await expect(page.locator('.et-district-map')).toHaveCSS('border-top-width', '0px');
  await expect(categories.locator('a[href^="/kategorie/"]')).toHaveCount(1);
  const destinations = await page.locator('[data-spot-card] h3 a')
    .evaluateAll(links => links.map(link => link.getAttribute('href')));
  expect(destinations).toHaveLength(5);
  expect(new Set(destinations).size).toBe(5);
  expect(destinations).not.toContain('/restaurant/bar-basta');
  const stories = magazines.locator('a[href^="/news/"]');
  await expect(stories).toHaveCount(2);
  await expect(stories.first()).toHaveAttribute('href', '/news/bar-basta-berlin-mitte-hip-hop-fleischbaellchen');
  for (const story of await stories.all()) {
    const cover = story.locator('[data-magazine-cover]');
    await expect(cover).toHaveCount(1);
    await expect(cover.locator('..')).toHaveCSS('rotate', /^-?[1-9]\d*deg$/);
    await expect(story.locator('strong')).toBeVisible();
  }
  expect(await stories.last().getAttribute('href')).not.toBe(await stories.first().getAttribute('href'));
  await expect(page.getByRole('link', { name: 'Berlin Map öffnen – Mitte' })).toHaveAttribute('href', '/map?bezirk=mitte');
  await expect(page.locator('#discovery-next')).toHaveCSS('text-align', 'center');
  const sectionSize = await page.locator('#spot-articles').evaluate(el => getComputedStyle(el).fontSize);
  expect(parseFloat(sectionSize)).toBeGreaterThanOrEqual(32);
  const spotSize = await page.locator('[data-spot-card] h3').first().evaluate(el => getComputedStyle(el).fontSize);
  expect(parseFloat(spotSize)).toBeLessThan(parseFloat(sectionSize));
  for (const title of [
    categories.getByRole('heading', { level: 2 }),
    page.locator('#discovery-next'),
  ]) {
    await expect(title).toHaveCSS('font-size', sectionSize);
  }
});

for (const locale of ['de', 'en']) {
  test('restaurant features a public card after the story and zooms it (' + locale + ')', async ({ page, isMobile }) => {
    const de = locale === 'de';
    const prefix = de ? '' : '/en';
    await page.emulateMedia({ reducedMotion: de ? 'no-preference' : 'reduce' });
    await page.goto(prefix + '/restaurant/bar-basta');
    const feature = page.locator('#must-eat');
    const card = feature.locator('button[data-card-state="open"]');
    await expect(card).toBeVisible();
    await expect(feature).not.toContainText('Karte 011 · Bar Basta');
    const hint = feature.getByRole('link', { name: de ? 'Auf der Map aufdecken' : 'Reveal on the map', exact: true });
    await expect(hint).toHaveAttribute('href', prefix + '/map?r=bar-basta');
    const backs = feature.locator('a[data-card-state="covered"]');
    await expect(backs).toHaveCount(2);
    const targets = await backs.evaluateAll(links => links.map(link => link.getAttribute('href')));
    expect(new Set(targets).size).toBe(2);
    expect(targets.every(href => href?.startsWith(prefix + '/map?me='))).toBe(true);
    expect(await feature.evaluate(el => Boolean(el.compareDocumentPosition(document.getElementById('spot-tip')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator('..')).toHaveCSS('animation-name', de ? /nudge/ : 'none');
    if (isMobile) await card.tap();
    else await card.press('Enter');
    const zoom = page.getByRole('dialog', { name: /Bar Basta/ });
    await expect(zoom).toBeVisible();
    await zoom.getByRole('button', { name: de ? 'Großansicht schließen' : 'Close enlarged view' }).click();
    await expect(zoom).toBeHidden();
    await expect(card).toBeVisible();
    const [main, left, right] = await feature.locator('[data-card-state]').evaluateAll(cards =>
      cards.map(el => {
        const { top, bottom, left, right } = el.getBoundingClientRect();
        return { top, bottom, left, right, width: el.clientWidth };
      })
    );
    expect(left.width).toBeGreaterThanOrEqual(120);
    expect(right.width).toBe(left.width);
    expect(left.right).toBeLessThan(right.left);
    if (isMobile) expect(main.bottom).toBeLessThan(Math.min(left.top, right.top));
    else expect(right.right).toBeLessThan(main.left);
    const side = de ? 0 : 1;
    if (isMobile) await backs.nth(side).tap();
    else await backs.nth(side).click();
    await expect(page).toHaveURL(url => url.pathname + url.search === targets[side]);
    await expect(page.locator('[data-detail-root="must-eat"]')).toBeVisible();
  });
}

test('a mixed Must Eat pair shows separate cards with a direct reveal action', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: isMobile ? 'reduce' : 'no-preference' });
  await page.goto('/restaurant/kitten-deli');
  const section = page.locator('#must-eat');
  const front = section.locator('button[data-card-state="open"]');
  const back = section.getByRole('link', { name: 'Karte 2 von 2 auf der Map aufdecken' });
  await expect(back).toHaveText('Auf der Map aufdecken');
  await expect(section.locator('.et-btn')).toHaveCount(0);
  await expect(front).toBeVisible();
  await expect(back).toHaveAttribute('href', /^\/map\?me=.+/);
  const target = await back.getAttribute('href');
  await section.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(back).toBeInViewport();
  const [a, b] = await section.locator('[data-card-state] img').evaluateAll(images => images.map(image => {
    const { left, right, top, bottom, height } = image.getBoundingClientRect();
    return { left, right, top, bottom, height, width: image.clientWidth };
  }));
  expect(a.width).toBeGreaterThan(0);
  expect(a.width).toBe(b.width);
  if (isMobile) {
    expect(a.bottom).toBeLessThan(b.top);
    // Bei gedrehten Bildern hängt die Außenkante vom Seitenverhältnis ab.
    expect((a.left + a.right) / 2).toBeCloseTo((b.left + b.right) / 2, 0);
  } else {
    expect(a.right).toBeLessThan(b.left);
    expect(Math.abs(a.top - b.top)).toBeLessThan(a.height / 4);
  }
  if (isMobile) await front.tap();
  else await front.press('Enter');
  const zoom = page.getByRole('dialog', { name: /Kitten Deli/ });
  await expect(zoom).toBeVisible();
  await zoom.getByRole('button', { name: 'Großansicht schließen' }).click();
  await expect(zoom).toBeHidden();
  await expect(front).toBeVisible();
  if (isMobile) await back.tap();
  else await back.locator('img').click();
  await expect(page).toHaveURL(url => url.pathname + url.search === target);
});

test('restaurant article opens the issue on tap or from its desktop preview', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/restaurant/bar-basta');
  const link = page.getByRole('region', { name: 'Im Magazin' }).getByRole('link').first();
  const cover = link.locator('[data-magazine-cover]');
  await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const href = await link.getAttribute('href');
  const inside = cover.locator('[data-issue-preview]');
  if (isMobile) {
    await expect(inside).toBeHidden();    await expect(cover.locator('[data-cover-look]')).toHaveCSS('opacity', '1');
  } else {
    await cover.hover();
    await expect(inside).toBeVisible();
    await expect(inside).toHaveCSS('pointer-events', 'none');
    await expect(cover.locator('[data-sheet]')).toHaveCSS('pointer-events', 'none');
    await expect.poll(async () => Number(await inside.getAttribute('data-turn'))).toBeGreaterThan(.14);
    expect(href).toContain(await inside.locator('[data-print]').getAttribute('data-print'));
  }
  const box = (await cover.boundingBox())!;
  const x = box.x + box.width * .88;
  const y = box.y + box.height / 2;
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator('[data-page="news-article"] h1')).toBeVisible();
});

test('restaurant article pairs later photos on desktop with text between them on mobile', async ({ page, isMobile }) => {
  await page.goto('/restaurant/standard-serious-pizza');
  const group = page.locator('[data-photo-group]').first();
  const [first, second] = await group.locator('figure img').evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect().toJSON())
  );
  expect(first.top).toBeGreaterThan((await page.locator('[data-spot-hero]').boundingBox())!.y);
  const copy = group.locator(':scope > div');
  await expect(copy).toContainText(/\S/);
  const box = (await copy.boundingBox())!;
  if (isMobile) {
    expect(box.y).toBeGreaterThanOrEqual(first.bottom);
    expect(box.y + box.height).toBeLessThanOrEqual(second.top);
  } else {
    expect(first.top).toBeCloseTo(second.top);
    expect(second.right - first.left).toBeLessThanOrEqual(1120);
    expect(first.width).toBeCloseTo(second.width, 0);
    expect(first.height).toBeCloseTo(second.height, 0);
    expect(second.left - first.right).toBeCloseTo(24, 0);
    expect(box.y).toBeGreaterThanOrEqual(second.bottom);
  }
});

test('restaurant article keeps short Kolo sentences at reading size and opens up on desktop', async ({ page, isMobile }) => {
  await page.goto('/restaurant/kolo-coffee');
  const text = page.locator('article > div > p');
  const last = text.filter({ hasText: 'orangefarbenen Stühlen' });
  await expect(last).toBeVisible();
  const first = await text.first().evaluate(node => getComputedStyle(node).fontSize);
  await expect(last).toHaveCSS('font-size', first);
  await expect(last).toHaveCSS('font-weight', '400');
  if (!isMobile) {
    await expect(last).toHaveCSS('width', '740px');
    await expect(page.locator('[data-spot-hero]')).toHaveCSS('width', '630px');
    await expect(page.locator('[aria-labelledby="spot-facts"]')).toHaveCSS('width', '680px');
  }
});

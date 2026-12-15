import { expect, test } from './test';

for (const locale of ['de', 'en']) {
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

test('restaurant article centers the full profile and keeps the first photo on its own', async ({ page, isMobile }) => {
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
  for (const el of [page.locator('article h1'), facts, page.locator('#discovery-next')]) {
    await expect(el).toHaveCSS('text-align', 'center');
  }
  const discovery = page.locator('section[aria-labelledby="discovery-next"]');
  await expect(discovery.getByRole('heading', { name: 'Bezirk auf der Map' })).toBeVisible();
  const district = discovery.getByRole('link', { name: 'Friedrichshain erkunden' });
  await expect(district).toHaveAttribute('href', '/map?bezirk=friedrichshain');
  await expect(district.locator('svg [data-active]')).toHaveAttribute('data-map-area', 'friedrichshain');
  await expect(facts.locator('h2:first-child')).toHaveText('Restaurant Schneeweiß');
  const categories = page.getByRole('navigation', { name: 'Kategorien dieses Spots' });
  const pack = categories.getByRole('link', { name: 'Dinner' });
  await expect(pack).toHaveAttribute('href', '/kategorie/dinner');
  await expect(pack.locator('img')).toBeVisible();
  const recommendations = discovery.locator('li a');
  await expect(recommendations.first()).toBeVisible();
  for (const link of await recommendations.all()) {
    await expect(link.locator('.et-label')).toHaveCount(0);
    await expect(link).not.toContainText(/\d+\s+Must Eats?\b/i);
    await expect(link).not.toContainText(/\d+\s*(km|m)\b/i);
    await expect(link.getByRole('img', { name: 'Must-Eat-Karte' })).toBeVisible();
  }
  const ruled = page.locator('section[aria-labelledby="spot-facts"], article dl > div, section[aria-labelledby="discovery-next"] :is(ul, a)');
  expect(await ruled.evaluateAll(nodes => nodes.every(node => {
    const style = getComputedStyle(node);
    return style.borderTopWidth === '0px' && style.borderBottomWidth === '0px';
  }))).toBe(true);
  await page.emulateMedia({ reducedMotion: isMobile ? 'reduce' : 'no-preference' });
  await pack.scrollIntoViewIfNeeded();
  await expect(pack.locator('img')).toHaveCSS('rotate', '-6deg');
  await expect(pack.locator('img')).toHaveCSS('animation-name', isMobile ? 'none' : /packWiggle/);
  await expect(pack.locator('img')).toHaveCSS('animation-iteration-count', '1');
  await pack.click();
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

  const categories = page.getByRole('navigation', { name: 'Kategorien dieses Spots' });
  const magazines = page.locator('section[aria-labelledby="spot-articles"]');
  await expect(categories.locator('img').first()).toHaveCSS('width', isMobile ? '128px' : '148px');
  const sections = page.locator('main nav, section[aria-labelledby="spot-articles"], section[aria-labelledby="discovery-next"] > div');
  const surfaces = await sections.evaluateAll(nodes => nodes.map(node => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return { left, right, top, bottom, ground: style.backgroundColor, paper: getComputedStyle(node, '::before').backgroundImage };
  }));
  expect(surfaces).toHaveLength(4);
  expect(surfaces[1].paper).toContain('magazine-paper');
  expect(surfaces[0].ground).not.toBe(surfaces[1].ground);
  expect(surfaces[2].ground).not.toBe(surfaces[3].ground);
  for (const [i, surface] of surfaces.entries()) {
    expect(surface.left).toBeCloseTo(0, 0);
    expect(surface.right).toBeCloseTo(page.viewportSize()!.width, 0);
    if (i) expect(surface.top).toBeCloseTo(surfaces[i - 1].bottom, 0);
  }
  for (const links of [categories.locator('li'), magazines.locator('a')]) {
    const boxes = await links.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBeGreaterThan(1);
    if (isMobile) {
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].top).toBeGreaterThan(boxes[i - 1].bottom);
    } else {
      expect(boxes[1].top).toBeCloseTo(boxes[0].top);
      expect(boxes[1].left).toBeGreaterThan(boxes[0].right);
    }
  }
  const sectionSize = await page.locator('#spot-must-eats').evaluate(el => getComputedStyle(el).fontSize);
  expect(parseFloat(sectionSize)).toBeGreaterThanOrEqual(32);
  for (const title of [
    categories.getByRole('heading'),
    page.locator('#spot-articles'),
    page.locator('#discovery-next'),
    page.getByRole('heading', { name: 'Bezirk auf der Map' }),
  ]) {
    await expect(title).toHaveCSS('font-size', sectionSize);
  }
});

test('restaurant article lifts the magazine corner and opens the issue from that corner', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/restaurant/bar-basta');
  const link = page.getByRole('region', { name: 'Im Magazin' }).getByRole('link').first();
  const cover = link.locator('[data-magazine-cover]');
  const corner = link.locator('[data-page-curl]');
  await cover.scrollIntoViewIfNeeded();
  await expect(corner).toHaveCSS('animation-name', /liftCorner/);
  await expect(corner).toHaveCSS('pointer-events', 'none');
  const bounds = (await cover.boundingBox())!;
  const fold = (await corner.boundingBox())!;
  expect(fold.y).toBeCloseTo(bounds.y, 0);
  expect(fold.x + fold.width).toBeCloseTo(bounds.x + bounds.width, 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(corner).toHaveCSS('animation-name', 'none');
  expect(await corner.evaluate(el => el.getAnimations().length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const href = await link.getAttribute('href');
  const position = { x: bounds.width - 8, y: 8 };
  if (isMobile) await cover.tap({ position });
  else await cover.click({ position });
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator('[data-page="news-article"] h1')).toBeVisible();
});

test('restaurant article pairs later photos on desktop with text between them on mobile', async ({ page, isMobile }) => {
  await page.goto('/restaurant/standard-serious-pizza');
  const group = page.locator('[data-photo-group]').first();
  const [first, second] = await group.locator('figure').evaluateAll(nodes =>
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
    expect(first.width + second.width).toBeLessThanOrEqual(1120);
    expect(first.right).toBeCloseTo(second.left);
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

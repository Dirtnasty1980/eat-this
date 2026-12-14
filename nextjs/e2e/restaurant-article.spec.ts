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
    expect(await hero.evaluate(node => node.clientWidth)).toBe(isMobile ? viewport : 720);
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
    expect(first.width).toBe(720);
    expect(second.width).toBe(660);
  }
  const text = await page.locator('article > div > p').first().boundingBox();
  expect(text!.y).toBeGreaterThan(first.bottom);
  expect(text!.y + text!.height).toBeLessThan(second.top);
  for (const el of [page.locator('article h1'), facts, page.locator('#discovery-next')]) {
    await expect(el).toHaveCSS('text-align', 'center');
  }
  const discovery = page.locator('section[aria-labelledby="discovery-next"]');
  const district = discovery.getByRole('link', { name: 'Bezirk auf der Map' });
  await expect(district).toHaveAttribute('href', '/map?bezirk=friedrichshain');
  await expect(district.locator('svg [data-active]')).toHaveAttribute('data-map-area', 'friedrichshain');
  await expect(facts.locator('h2:first-child')).toHaveText('Restaurant Schneeweiß');
  const categories = page.getByRole('navigation', { name: 'Kategorien dieses Spots' });
  const pack = categories.getByRole('link', { name: 'Dinner' });
  await expect(pack).toHaveAttribute('href', '/kategorie/dinner');
  await expect(pack.locator('img')).toBeVisible();
  await expect(discovery.locator('#discovery-next')).toHaveCSS('text-transform', 'uppercase');
  const labels = await discovery.locator('li a').allTextContents();
  const meters = labels.map(text => {
    const match = text.match(/([\d,]+) (km|m)$/);
    if (!match) throw new Error(`Missing distance: ${text}`);
    return Number(match[1].replace(',', '.')) * (match[2] === 'km' ? 1000 : 1);
  });
  expect(meters).toEqual([...meters].sort((a, b) => a - b));
  const ruled = page.locator('section[aria-labelledby="spot-facts"], article dl > div, section[aria-labelledby="discovery-next"] :is(ul, a)');
  expect(await ruled.evaluateAll(nodes => nodes.every(node => {
    const style = getComputedStyle(node);
    return style.borderTopWidth === '0px' && style.borderBottomWidth === '0px';
  }))).toBe(true);
  await page.emulateMedia({ reducedMotion: isMobile ? 'reduce' : 'no-preference' });
  await pack.scrollIntoViewIfNeeded();
  await expect(pack.locator('img')).toHaveCSS('rotate', '-6deg');
  await expect(pack.locator('img')).toHaveCSS('animation-name', isMobile ? 'none' : /packWiggle/);
  await pack.click();
  await expect(page).toHaveURL(/\/kategorie\/dinner$/);
  await expect(page.locator('[data-category-pack="dinner"] img')).toBeVisible();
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
    expect(first.width + second.width).toBeLessThanOrEqual(960);
    expect(first.right).toBeCloseTo(second.left);
    expect(box.y).toBeGreaterThanOrEqual(second.bottom);
  }
});

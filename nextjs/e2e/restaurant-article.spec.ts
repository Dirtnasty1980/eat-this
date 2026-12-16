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
  const activeArea = district.locator('svg [data-active]');
  await expect(activeArea).toHaveAttribute('data-map-area', 'friedrichshain');
  // Auch eine fehlende SVG-Datei ließe ein leeres Element mit data-active stehen.
  await expect.poll(() => activeArea.evaluate((shape: SVGGraphicsElement) => shape.getBBox().width)).toBeGreaterThan(0);
  await expect(facts.locator('h2:first-child')).toHaveText('Restaurant Schneeweiß');
  const categories = page.getByRole('navigation', { name: 'Kategorien dieses Spots' });
  const pack = categories.getByRole('link', { name: 'Dinner', exact: true });
  await expect(pack).toHaveAttribute('href', '/kategorie/dinner');
  await expect(pack.locator('img')).toBeVisible();
  await expect(discovery.locator('[data-spot-card]')).toHaveCount(0);
  await expect(discovery.getByRole('heading', { name: /^Mehr in / })).toHaveCount(0);
  const ruled = page.locator('section[aria-labelledby="spot-facts"], article dl > div, section[aria-labelledby="discovery-next"] :is(ul, a)');
  expect(await ruled.evaluateAll(nodes => nodes.every(node => {
    const style = getComputedStyle(node);
    return style.borderTopWidth === '0px' && style.borderBottomWidth === '0px';
  }))).toBe(true);
  await page.emulateMedia({ reducedMotion: isMobile ? 'reduce' : 'no-preference' });
  await pack.scrollIntoViewIfNeeded();
  await expect(pack.locator('img')).toHaveCSS('animation-name', 'none');
  await expect(categories.getByRole('link', { name: 'Alle Dinner-Spots' })).toHaveAttribute('href', '/kategorie/dinner');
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
  const packs = categories.getByRole('button');
  await expect(packs).toHaveCount(3);
  const destinations = await categories.locator('a[href^="/restaurant/"]').evaluateAll(links => links.map(a => a.getAttribute('href')));
  expect(destinations).toHaveLength(6);
  const district = await page.locator('[aria-labelledby="discovery-next"] [data-spot-card]')
    .evaluateAll(links => links.map(link => link.getAttribute('href')));
  expect(district).toHaveLength(4);
  expect(new Set([...destinations, ...district]).size).toBe(10);
  const pictures = packs.locator('img');
  const dimensions = () => pictures.evaluateAll(images => images.map(image => {
    const { width, height } = image.getBoundingClientRect();
    return [Math.round(width), Math.round(height)];
  }));
  const sizes = await dimensions();
  expect(new Set(sizes.map(pair => pair.join('x'))).size).toBe(1);
  await expect(categories).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  for (const slug of ['dinner', 'breakfast', 'drinks']) {
    const choice = categories.locator('button[aria-controls="group-' + slug + '"]');
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await expect(categories.locator('button[aria-pressed="true"]')).toHaveCount(1);
    expect(await dimensions()).toEqual(sizes);
    await expect.poll(() => packs.evaluateAll(items => items.every(item => {
      const label = item.querySelector('span')!;
      return getComputedStyle(label, '::before').content === 'none'
        && (getComputedStyle(label).color !== getComputedStyle(item).color) === (item.getAttribute('aria-pressed') === 'true');
    }))).toBe(true);
    const spots = categories.locator('a[href^="/restaurant/"]:visible');
    await expect(spots).toHaveCount(2);
    const [first, second] = await spots.evaluateAll(links => links.map(link => link.getBoundingClientRect().toJSON()));
    if (isMobile) {
      expect(first.width).toBeCloseTo(await categories.evaluate(el => el.clientWidth), 0);
      expect(first.bottom).toBeLessThan(second.top);
    } else {
      expect(first.right).toBeLessThan(second.left);
    }
    await expect(categories.locator('a[href="/kategorie/' + slug + '"]')).toBeVisible();
    await expect(categories.locator('a[href="/restaurant/bar-basta"]')).toHaveCount(0);
  }
  await expect(magazines.locator('time')).toHaveCount(3);
  const covers = magazines.locator('[data-magazine-cover]');
  await expect(covers).toHaveCount(3);
  for (const cover of await covers.all()) {
    await expect(cover.locator('..')).toHaveCSS('rotate', /^-?[1-9]\d*deg$/);
  }
  await expect(magazines.getByText('Artikel lesen')).toBeVisible();
  await expect(magazines.locator('a').nth(1)).toContainText(/Ausgabe \d+ · \d+\./);
  await expect(page.getByText('Mitte erkunden')).toHaveCSS('background-color', 'rgb(168, 43, 46)');
  const sectionSize = await page.locator('#spot-articles').evaluate(el => getComputedStyle(el).fontSize);
  expect(parseFloat(sectionSize)).toBeGreaterThanOrEqual(32);
  const spotSize = await page.locator('[data-spot-card] h3').first().evaluate(el => getComputedStyle(el).fontSize);
  expect(parseFloat(spotSize)).toBeLessThan(parseFloat(sectionSize));
  for (const title of [
    categories.getByRole('heading'),
    page.locator('#discovery-next'),
    page.getByRole('heading', { name: 'Bezirk auf der Map' }),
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

test('restaurant article lifts the magazine corner and opens the issue from that corner', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/restaurant/bar-basta');
  const link = page.getByRole('region', { name: 'Im Magazin' }).getByRole('link').first();
  const cover = link.locator('[data-magazine-cover]');
  const corner = link.locator('[data-page-curl]');
  await cover.scrollIntoViewIfNeeded();
  await expect(corner).toHaveCSS('animation-name', /liftCorner/);
  await expect(corner).toHaveCSS('pointer-events', 'none');
  // Lage im ungedrehten Heft prüfen, der äußere Rahmen ist durch die Neigung größer.
  expect(await corner.evaluate(el => el instanceof HTMLElement && el.offsetTop === 0 &&
    Math.abs(el.offsetLeft + el.offsetWidth - el.offsetParent!.clientWidth) <= 1)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(corner).toHaveCSS('animation-name', 'none');
  expect(await corner.evaluate(el => el.getAnimations().length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const href = await link.getAttribute('href');
  const fold = (await corner.boundingBox())!;
  const x = fold.x + fold.width / 2;
  const y = fold.y + fold.height / 2;
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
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

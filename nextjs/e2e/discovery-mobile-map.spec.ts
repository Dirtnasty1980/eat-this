import { observeDistrictZoom } from './district-zoom';
import { expect, test, type Page } from './test';

test.beforeEach(async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 375, height: 812 });
});

async function expectPaperFooter(page: Page, screenshot: string) {
  const footer = page.locator('[data-site-footer]');
  await expect(footer).toHaveCount(1);
  await expect(footer.locator(':scope > [data-paper-photo]')).toHaveCount(1);
  const preceding = footer.locator('xpath=preceding-sibling::*[1]');
  expect(await preceding.evaluate(element => {
    const next = element.nextElementSibling!;
    return Math.abs(next.getBoundingClientRect().top - element.getBoundingClientRect().bottom);
  })).toBeLessThan(1);
  await expect(footer).toHaveCSS('background-image', 'none');
  await footer.scrollIntoViewIfNeeded();
  await page.screenshot({ path: screenshot });
}

/** Use an actual point inside the polygon, including WebKit's SVG hit test. */
async function selectDistrict(page: Page, slug: string, touch: boolean) {
  const point = await page.locator(`[data-map-area="${slug}"] path`).evaluate(node => {
    const path = node as SVGPathElement;
    const bounds = path.getBBox();
    const matrix = path.getScreenCTM()!;
    for (let y = .2; y <= .8; y += .1) for (let x = .2; x <= .8; x += .1) {
      const local = new DOMPoint(bounds.x + bounds.width * x, bounds.y + bounds.height * y);
      if (!path.isPointInFill(local)) continue;
      const screen = local.matrixTransform(matrix);
      if (path.parentElement!.contains(document.elementFromPoint(screen.x, screen.y))) return { x: screen.x, y: screen.y };
    }
    throw new Error('No visible hit target inside district');
  });
  if (touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

for (const locale of ['de', 'en'] as const) {
  for (const motion of ['no-preference', 'reduce'] as const) {
    test(`unlabelled Berlin map opens a district page and returns (${locale}, ${motion})`, async ({ page, isMobile }) => {
      const prefix = locale === 'de' ? '' : '/en';
      await page.emulateMedia({ reducedMotion: motion });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${prefix}/bezirk`);
      await page.evaluate(() => document.fonts.ready);
      const map = page.getByRole('group', { name: locale === 'de' ? 'Berlin-Karte' : 'Map of Berlin', exact: true });
      await expect(map.locator('[data-map-area]')).toHaveCount(24);
      await expect(map.locator('text')).toHaveCount(0);
      await expect(page.locator('[data-map-remy], #magazine-title, #discovery-preview')).toHaveCount(0);
      await expect(page.locator('#discovery-map-help')).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1, name: 'Berlin' })).toBeVisible();
      await expect(page.locator('#discovery-announcement')).toBeEmpty();
      await map.evaluate(node => {
        const widths: number[] = [];
        (window as unknown as { discoveryWidths: number[] }).discoveryWidths = widths;
        new MutationObserver(() => widths.push(Number(node.getAttribute('viewBox')!.split(' ')[2])))
          .observe(node, { attributes: true, attributeFilter: ['viewBox'] });
      });
      await expect(map.locator('[data-map-boundaries]')).toHaveCSS('opacity', '1');
      await expect(map).toHaveAttribute('viewBox', '0 0 640 550');
      expect(await page.evaluate(() => (window as unknown as { discoveryWidths: number[] }).discoveryWidths)).toEqual([]);
      const shared = await observeDistrictZoom(map.locator('[data-map-area="mitte"] path'));
      const outline = await map.locator('[data-map-area="mitte"] path').getAttribute('d');
      await page.screenshot({ path: `/tmp/eat-this-map-redesign/qa/${isMobile ? 'phone' : 'desktop'}-${locale}-${motion}-overview.png` });
      await selectDistrict(page, 'mitte', isMobile);
      await expect(page).toHaveURL(`${prefix}/bezirk/mitte`);
      await expect(page.locator('h1')).toHaveText(locale === 'de' ? 'Restaurants in Berlin-Mitte' : 'Where to eat in Berlin Mitte');
      await expect(page.locator('[data-district-outline="mitte"]')).toBeVisible();
      await expect(page.locator('[data-district-outline] path')).toHaveAttribute('d', outline!);
      expect(await page.locator('#restaurants [data-spot-card]').count()).toBeGreaterThan(0);
      await expect.poll(() => page.locator('#restaurants img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      expect(await page.locator('body').evaluate(node => node.scrollWidth <= innerWidth + 1)).toBe(true);
      const widths = await page.evaluate(() => (window as unknown as { discoveryWidths: number[] }).discoveryWidths);
      if (shared && motion !== 'reduce') await expect(page.locator('html')).toHaveAttribute('data-zoom', 'shared');
      if (motion === 'reduce' || shared) expect(widths).toEqual([]);
      else {
        expect(widths.some(width => width > 200 && width < 640)).toBe(true);
        expect(widths.every((width, index) => index === 0 || width <= widths[index - 1])).toBe(true);
      }
      await page.screenshot({ path: `/tmp/eat-this-map-redesign/qa/${isMobile ? 'phone' : 'desktop'}-${locale}-${motion}-mitte.png` });
      const heroBackground = await page.locator('main').evaluate(el => getComputedStyle(el).backgroundImage);
      const mapReturn = page.locator('nav:has([data-map-view="return"])');
      await expect(mapReturn).toHaveCSS('background-image', heroBackground);
      await expectPaperFooter(page, `/tmp/eat-this-district-paper/${test.info().project.name}-${locale}-${motion}-detail.png`);
      await page.getByRole('navigation', { name: locale === 'de' ? 'Zur Berlin-Karte' : 'Back to the Berlin map', exact: true }).getByRole('link').click();
      await expect(page).toHaveURL(`${prefix}/bezirk`);
      await expect(map).toHaveAttribute('viewBox', '0 0 640 550');
      await expect(page.locator('[data-map-opening]')).toHaveAttribute('data-map-opening', 'false');
      await expect(page.locator('main [data-paper-photo]')).toHaveCount(0);
      await expect(page.locator('main')).toHaveCSS('background-image', heroBackground);
      await expectPaperFooter(page, `/tmp/eat-this-district-paper/${test.info().project.name}-${locale}-${motion}-index.png`);
      expect(errors).toEqual([]);
    });
  }
}

test('hover and keyboard focus identify the district without map labels or underlines', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/bezirk');
  const district = page.getByRole('navigation', { name: 'Alle Bezirke', exact: true }).getByRole('link', { name: 'Mitte', exact: true });
  await district.focus();
  await expect(page.locator('#discovery-announcement')).toContainText('Mitte');
  await expect(district).toHaveAttribute('data-highlighted', 'true');
  expect(await district.evaluate(node => getComputedStyle(node).outlineStyle)).toBe('none');
  expect(await district.evaluate(node => getComputedStyle(node).textDecorationLine)).toBe('none');
  await district.press('Enter');
  await expect(page).toHaveURL(/\/bezirk\/mitte$/);
  const back = page.getByRole('link', { name: 'Zur Berlin-Karte', exact: true });
  if (!isMobile) await back.hover();
  expect(await back.evaluate(node => getComputedStyle(node).textDecorationLine)).toBe('none');
  await page.goBack();
  await expect(page.locator('[data-map-view]')).toHaveAttribute('viewBox', '0 0 640 550');
  if (!isMobile) {
    await district.hover();
    await expect(page.locator('#discovery-announcement')).toContainText('Mitte');
    await expect(district).toHaveAttribute('data-highlighted', 'true');
  }
});

test('every map area responds and Friedenau opens directly', async ({ page, isMobile }) => {
  await page.goto('/bezirk');
  const nav = page.getByRole('navigation', { name: 'Alle Bezirke', exact: true });
  await expect(nav.locator('a[data-map-area], [role="button"][data-map-area]')).toHaveCount(24);
  const links = await nav.getByRole('link').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
  expect(links).toContain('/bezirk/friedenau');
  expect(links.every(href => href?.startsWith('/bezirk/'))).toBe(true);
  await selectDistrict(page, 'spandau', isMobile);
  await expect(page.locator('#discovery-announcement')).toContainText('Spandau');
  await expect(page.locator('#discovery-announcement')).toContainText('Noch keine Spots');
  await nav.getByRole('button', { name: 'Reinickendorf' }).press('Enter');
  await expect(page.locator('#discovery-announcement')).toContainText('Reinickendorf');
  await selectDistrict(page, 'friedenau', isMobile);
  await expect(page).toHaveURL('/bezirk/friedenau');
  await expect(page.locator('[data-district-outline="friedenau"]')).toBeVisible();
});

test('Friedenau has extra touch space without covering adjoining spots', async ({ page, isMobile }) => {
  await page.goto('/bezirk');
  const target = await page.locator('[data-map-area="friedenau"] path').evaluate(node => {
    const path = node as SVGPathElement;
    const matrix = path.getScreenCTM()!;
    const center = new DOMPoint(236, 330).matrixTransform(matrix);
    function areaAt(point: DOMPoint) {
      return document.elementFromPoint(point.x, point.y)?.closest('[data-map-area]')?.getAttribute('data-map-area');
    }
    const west = new DOMPoint(center.x - 12, center.y);
    return {
      x: west.x, y: west.y,
      west: areaAt(west),
      east: areaAt(new DOMPoint(249, 330).matrixTransform(matrix)),
      south: areaAt(new DOMPoint(236, 347).matrixTransform(matrix)),
    };
  });
  expect(target.east).toBe('schoeneberg');
  expect(target.south).toBe('steglitz');
  if (isMobile) {
    expect(target.west).toBe('friedenau');
    await page.touchscreen.tap(target.x, target.y);
    await expect(page).toHaveURL('/bezirk/friedenau');
  } else {
    expect(target.west).toBe('wilmersdorf');
  }
});

test('district list, counts and map stay in sync', async ({ page, isMobile }) => {
  await page.goto('/bezirk');
  const map = page.getByRole('group', { name: 'Berlin-Karte' });
  const directory = page.getByRole('navigation', { name: 'Bezirke als Liste' });
  const rows = directory.getByRole('link');
  const links = await map.getByRole('link').evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
  const names = await rows.evaluateAll(nodes => nodes.map(n => n.firstElementChild!.textContent!));
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'de')));
  const targets = await rows.evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
  expect(targets).toEqual(expect.arrayContaining(links));
  for (const row of await rows.all()) await expect(row).toHaveAccessibleName(/ [1-9]\d* Spots?$/);

  const mapBox = (await map.boundingBox())!;
  const listBox = (await directory.boundingBox())!;
  if (isMobile) expect(listBox.y).toBeGreaterThan(mapBox.y + mapBox.height);
  else expect(mapBox.x).toBeGreaterThan(listBox.x + listBox.width);

  const mitte = map.getByRole('link', { name: 'Mitte', exact: true });
  const item = directory.getByRole('link', { name: /^Mitte / });
  const status = page.locator('#discovery-announcement');
  await item.focus();
  await expect(mitte).toHaveAttribute('data-highlighted', 'true');
  await expect(status).toContainText('Mitte');
  await mitte.focus();
  await expect(item).toHaveAttribute('data-highlighted', 'true');
  if (!isMobile) {
    await directory.getByRole('link', { name: /^Wedding / }).hover();
    await expect(map.getByRole('link', { name: 'Wedding' })).toHaveAttribute('data-highlighted', 'true');
    await expect(item).toHaveAttribute('data-highlighted', 'false');
    await mitte.hover();
    await expect(item).toHaveAttribute('data-highlighted', 'true');
    await expect(mitte).toHaveCSS('fill', 'rgb(217, 56, 42)');
  }
  await item.press('Enter');
  await expect(page).toHaveURL('/bezirk/mitte');
  const count = await page.locator('main [data-spot-card]').count();
  await page.goBack();
  await expect(item).toHaveAccessibleName(`Mitte ${count} Spots`);
});

test('districts with spots stand out from empty areas without motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/bezirk');
  const active = page.locator('[data-map-area="mitte"]');
  const empty = page.locator('[data-map-area="spandau"]');
  await expect(active).toHaveCSS('fill', 'rgb(21, 18, 14)');
  await expect(empty).not.toHaveCSS('fill', 'rgb(21, 18, 14)');
  const seconds = await active.evaluate(node => parseFloat(getComputedStyle(node).transitionDuration));
  expect(seconds).toBeLessThanOrEqual(0.00001);
  await expect(page.getByRole('navigation', { name: 'Bezirke als Liste' })).not.toContainText('Spandau');
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`district names open without moving the map (${motion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto('/bezirk');
    const link = page.getByRole('navigation', { name: 'Bezirke als Liste' }).getByRole('link', { name: /^Steglitz / });
    await link.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await observeDistrictZoom(page.locator('[data-map-area="steglitz"] path'));
    const name = link.getByText('Steglitz', { exact: true });
    const start = (await name.boundingBox())!;
    if (isMobile) await name.tap();
    else await name.click();
    await expect(page).toHaveURL('/bezirk/steglitz');
    const title = page.locator('#district-title');
    await expect(title).toHaveText('Steglitz');
    const origin = await title.evaluate(element => {
      const flight = element.getAnimations().find(animation => animation.id === 'district-name');
      if (!flight) return null;
      const frame = (flight.effect as KeyframeEffect).getKeyframes()[0];
      const transform = new DOMMatrix(String(frame.transform));
      return { dx: transform.m41, dy: transform.m42, scale: transform.a };
    });
    if (motion === 'reduce') expect(origin).toBeNull();
    else {
      expect(origin).not.toBeNull();
      expect(origin!.scale).toBeLessThan(1);
      await expect.poll(() => title.evaluate(el => el.getAnimations().length)).toBe(0);
      const end = (await title.boundingBox())!;
      expect(end.x + origin!.dx).toBeCloseTo(start.x, 0);
      expect(end.y + origin!.dy).toBeCloseTo(start.y, 0);
    }
    await expect(page.locator('[data-district-outline="steglitz"]')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-zoom');
  });
}

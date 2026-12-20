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
      // The entrance finishes without changing the camera, so there is no
      // unsolicited zoom even when animations are enabled.
      if (motion === 'no-preference') await expect(map.locator('[data-map-boundaries]')).not.toHaveAttribute('style', /opacity:/);
      await expect(map).toHaveAttribute('viewBox', '0 0 640 550');
      expect(await page.evaluate(() => (window as unknown as { discoveryWidths: number[] }).discoveryWidths)).toEqual([]);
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
      const sharedZoom = await page.evaluate(() => typeof document.startViewTransition === 'function');
      if (motion === 'reduce' || sharedZoom) expect(widths).toEqual([]);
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

for (const mode of ['shared', 'fallback', 'reduce'] as const) {
  test(`district names open with the map zoom (${mode})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference' });
    if (mode === 'fallback') {
      await page.addInitScript(() => Object.defineProperty(document, 'startViewTransition', { value: undefined }));
    }
    await page.goto('/bezirk');
    const link = page.getByRole('navigation', { name: 'Bezirke als Liste' }).getByRole('link', { name: /^Wedding / });
    if (isMobile) await link.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const region = page.locator('[data-map-area="wedding"] path');
    const outline = await region.getAttribute('d');
    const shared = await observeDistrictZoom(region);
    if (isMobile) await link.tap();
    else await link.click();
    await expect(page).toHaveURL('/bezirk/wedding');
    await expect(page.locator('[data-district-outline="wedding"] path')).toHaveAttribute('d', outline!);
    const root = page.locator('html');
    if (mode === 'reduce') await expect(root).not.toHaveAttribute('data-zoom');
    else await expect(root).toHaveAttribute('data-zoom', shared ? 'shared' : 'fallback');
  });
}

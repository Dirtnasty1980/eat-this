import { expect, test } from './test';

test.describe('desktop search links', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  for (const query of ['cat=dinner&bezirk=mitte', 'price=20', 'q=Gazzo', 'q=xyzxyzzxyz', 'bezirk=neukoelln&price=100&q=Pizza', 'q=Pizza']) {
    test(`opening the interactive map keeps the search in place (${query})`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'Desktop map geometry');
      await page.addInitScript(() => {
        let shift = 0;
        new PerformanceObserver(entries => {
          for (const entry of entries.getEntries()) {
            const layout = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
            if (!layout.hadRecentInput) shift += layout.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
        Object.defineProperty(window, 'mapLayoutShift', { get: () => shift });
      });
      await page.goto('/map?' + query, { waitUntil: 'domcontentloaded' });
      const search = new URLSearchParams(query).get('q');
      if (search) await expect(page.getByRole('searchbox')).toHaveValue(search);
      else await expect(page.locator('[data-filter-chip-row]')).toContainText(query.includes('dinner') ? /Dinner/i : '€');
      await expect(page.locator('[data-opening-plane]')).toHaveCount(0);
      await expect(page.locator('[data-sheet-content] [data-list-row]').first()).toBeVisible();
      const shift = await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return Reflect.get(window, 'mapLayoutShift');
      });
      expect(shift).toBeLessThanOrEqual(0.1);
    });
  }
});

test.describe('server search preview', () => {
  test.use({ javaScriptEnabled: false });
  test('the original HTML shows the requested spot or filtered alternatives', async ({ page }) => {
    await page.goto('/map?cat=dinner&bezirk=mitte');
    await expect(page.locator('[data-filter-chip-row]')).toContainText(/Dinner/i);
    await expect(page.locator('[data-list-row]').first()).toContainText(/Mitte/i);
    await expect(page.locator('[data-opening-pin]').first()).toBeVisible();
    await page.goto('/map?q=Gazzo');
    await expect(page.getByRole('searchbox')).toHaveValue('Gazzo');
    await expect(page.locator('[data-list-row]')).toHaveCount(1);
    await expect(page.locator('[data-opening-pin]')).toHaveAccessibleName('Gazzo');
    await page.goto('/map?bezirk=neukoelln&price=100&q=Pizza');
    await expect(page.locator('[data-opening-pin]')).toHaveCount(0);
    await expect(page.locator('[data-recovery] h3')).toHaveText(/Treffer ohne Preisfilter/);
    await expect(page.locator('[data-recommendation]').first()).toContainText('Neukölln');
  });
});

test('desktop search fits the results before loading the street renderer on zoom', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones prepare streets for touch gestures');
  await page.goto('/map?q=Pizza');
  const overview = page.locator('[data-overview-map]');
  await expect(overview).toBeVisible();
  await expect(page.locator('[data-opening-plane]')).toHaveCount(0);
  const panel = await page.locator('[data-map-sheet]').boundingBox();
  const pins = overview.locator('[data-spot-pin]');
  const total = parseInt(await page.locator('[data-search-count]').innerText(), 10);
  await expect(pins).toHaveCount(total);
  await expect.poll(() => pins.evaluateAll((elements, right) => elements.every(element => {
    const rect = element.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= right && rect.top >= 0 && rect.bottom <= innerHeight;
  }), panel!.x)).toBe(true);
  await expect(page.locator('.maplibregl-canvas')).toHaveCount(0);
  await overview.focus();
  await page.keyboard.press('+');
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
});

for (const width of [1440, 1920]) {
  test(`desktop district search loads streets when the panel reveals the edge at ${width}px`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Only desktop has a side panel');
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/map?bezirk=neukoelln&price=100&q=Pizza');
    const plane = page.locator('[data-zoom-plane]');
    const panel = page.locator('[data-map-sheet]');
    await expect(plane).toBeAttached();
    await expect.poll(() => plane.evaluate(el => el.getBoundingClientRect().right)).toBeLessThan(width);
    const edge = (await panel.boundingBox())!.x;
    const right = await plane.evaluate(el => el.getBoundingClientRect().right);
    expect(right).toBeGreaterThanOrEqual(edge);
    const outline = page.locator('[data-overview-map] .leaflet-overlay-pane path').first();
    await expect.poll(() => outline.evaluate((path, limit) => {
      const box = path.getBoundingClientRect();
      return box.left >= 0 && box.right <= limit && box.top >= 0 && box.bottom <= innerHeight;
    }, edge)).toBe(true);
    await expect(page.locator('.maplibregl-canvas')).toHaveCount(0);
    await page.getByRole('button', { name: 'Ergebnisliste ausblenden' }).click();
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  });
}

test('the first spot name appears only in its headline', async ({ page }) => {
  await page.goto('/map?q=The+Barn');
  const first = page.locator('[data-list-row]').first();
  const title = first.locator('h2');
  await expect(title).toContainText(/The Barn/i);
  await expect(first.getByText((await title.textContent())!, { exact: true })).toHaveCount(1);
});

test('a width change reframes all four individual search results', async ({ page, isMobile }) => {
  await page.goto('/map?q=Pizza+Neuk%C3%B6lln');
  const pins = page.locator('[data-spot-pin]:visible');
  await expect(pins).toHaveCount(4);
  await page.setViewportSize(isMobile ? { width: 1320, height: 840 } : { width: 360, height: 780 });
  await expect.poll(() => pins.evaluateAll(elements => {
    const sheet = document.querySelector('[data-map-sheet]')!.getBoundingClientRect();
    const right = innerWidth >= 1024 ? sheet.left : innerWidth;
    const bottom = innerWidth >= 1024 ? innerHeight : sheet.top;
    return elements.filter(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= right && r.top >= 50 && r.bottom <= bottom;
    }).length;
  })).toBe(4);
});

test('the Common story expands in place and keeps the Insider tip', async ({ page }) => {
  await page.goto('/map?r=common');
  const story = page.locator('[data-map-story]');
  await expect(story).toContainText('Kardamomknoten');
  await expect(story.locator('p')).toHaveCount(1);
  const insider = page.getByText(/Abends eine Pizza aus dem Fenster im Hof/);
  await expect(insider).toBeVisible();
  await story.getByRole('button', { name: /Weiterlesen/i }).click();
  await expect(story).toContainText('August 63');
  await expect(insider).toBeVisible();
  await story.getByRole('button', { name: /Weniger/i }).click();
  await expect(story).not.toContainText('August 63');
});

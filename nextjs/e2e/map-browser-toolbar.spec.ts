import { expect, test, type Page } from './test';

async function geometry(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };
    return {
      canvas: box('[data-live-map-layer]'),
      marker: box(document.querySelector('[data-spot-pin][aria-pressed=true]') ? '[data-spot-pin][aria-pressed=true]' : '[data-spot-pin]'),
      menu: box('[data-map-burger]'),
      scrollY: window.scrollY,
    };
  });
}

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`phone map stays anchored through browser-toolbar height changes (${reducedMotion})`, async ({ page }, info) => {
    test.skip(info.project.name === 'desktop', 'Phone browser chrome.');
    await page.emulateMedia({ reducedMotion });
    // Emulated viewports report themselves as the screen. A phone's screen
    // keeps its full size while the browser toolbar shows and hides.
    await page.addInitScript(() => {
      const portrait = () => window.innerHeight >= window.innerWidth;
      Object.defineProperty(window.screen, 'width', { get: () => (portrait() ? 390 : 844) });
      Object.defineProperty(window.screen, 'height', { get: () => (portrait() ? 844 : 390) });
    });
    await page.setViewportSize({ width: 390, height: 760 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addLocatorHandler(page.getByRole('button', { name: 'Später', exact: true }), async () => {
      await page.getByRole('button', { name: 'Später', exact: true }).click();
    });
    await page.goto('/map');
    await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 700, behavior: 'instant' }));
    const canvas = page.locator('.maplibregl-canvas');
    await expect(canvas).toBeVisible();
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
    // Measure the menu in the same font on both sides of the resize.
    await page.evaluate(() => document.fonts.ready);
    const initial = await geometry(page);
    // Translucent in-app address bars can expose scrolled rows above y=0.
    // Check the renderer itself, since a taller wrapper can still be empty.
    expect((await canvas.boundingBox())!.y).toBeLessThanOrEqual(-112);
    // Some embedded browsers resize even lvh with their toolbar. Keep width
    // and scroll position constant while driving that same layout change.
    for (const height of [844, 760, 844, 760]) {
      await page.setViewportSize({ width: 390, height });
      await page.waitForTimeout(250);
      const current = await geometry(page);
      expect(current.canvas).toEqual(initial.canvas);
      expect(current.marker).toEqual(initial.marker);
      expect(current.menu).toEqual(initial.menu);
      expect(current.scrollY).toBe(initial.scrollY);
      expect(current.canvas.y + current.canvas.height).toBeGreaterThanOrEqual(height);
    }
    // A real width change must still resize the map, including rotation back.
    await page.setViewportSize({ width: 844, height: 390 });
    // Fractional device pixel ratios leave a sub-pixel remainder.
    await expect.poll(async () => Math.round((await geometry(page)).canvas.height)).toBe(390);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => Math.round((await geometry(page)).canvas.width)).toBe(390);
    await page.waitForTimeout(250);
    const rotated = await geometry(page);
    await page.setViewportSize({ width: 390, height: 760 });
    await page.waitForTimeout(250);
    const afterRotation = (await geometry(page)).canvas;
    expect(afterRotation.x).toBe(rotated.canvas.x);
    expect(afterRotation.y).toBe(rotated.canvas.y);
    expect(afterRotation.width).toBe(rotated.canvas.width);
    // WebKit can round the full-height area plus its 1px top overlap on either frame.
    expect(Math.abs(afterRotation.height - rotated.canvas.height)).toBeLessThanOrEqual(1);
    const search = page.locator('[data-map-body]').getByRole('search').locator('label');
    await expect(search).toBeVisible();
    await search.click();
    const input = page.getByRole('searchbox');
    await expect(input).toBeFocused();
    const beforeKeyboard = await geometry(page);
    await page.setViewportSize({ width: 390, height: 500 });
    await expect(input).toBeInViewport();
    await page.waitForTimeout(250);
    expect((await geometry(page)).canvas).toEqual(beforeKeyboard.canvas);
    await input.press('Enter');
    await page.setViewportSize({ width: 390, height: 760 });
    const row = page.locator('[data-list-row]').first();
    await row.getByRole('button').first().click();
    await expect(page.locator('[data-detail-root="restaurant"]')).toBeVisible();
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
    await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toBeVisible();
    // Allow the detail flight and its selected-pin animation to settle.
    await page.waitForTimeout(800);
    const detail = await geometry(page);
    expect((await page.locator('.maplibregl-canvas').boundingBox())!.y).toBeLessThanOrEqual(-112);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    expect((await geometry(page)).canvas).toEqual(detail.canvas);
    expect((await geometry(page)).marker).toEqual(detail.marker);
    await page.goBack();
    await expect(page.locator('[data-detail-root="restaurant"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('desktop map follows height changes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop browser resize.');
  await page.goto('/map');
  await expect(page.locator('[data-live-map-layer]')).toBeVisible();
  for (const width of [1440, 390]) {
    for (const height of [760, 900]) {
      await page.setViewportSize({ width, height });
      // The toolbar extension is above y=0. Only the bottom edge follows height.
      await expect.poll(() => page.locator('[data-live-map-layer]').evaluate(canvas => {
        const { top, bottom } = canvas.getBoundingClientRect();
        return { top, bottom };
      })).toEqual(width < 768 ? { top: -120, bottom: height + 1 } : { top: 0, bottom: height });
    }
  }
});

async function holdScripts(page: Page) {
  let release!: () => void;
  const scripts = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/chunks/**', async route => {
    await scripts;
    await route.continue();
  });
  return release;
}

for (const locale of ['de', 'en']) {
  test(`first tap and typed search survive delayed map hydration (${locale})`, async ({ page }, info) => {
    test.skip(info.project.name === 'desktop', 'Touch input before hydration.');
    const release = await holdScripts(page);
    const field = page.locator('input[name="map-search"]');
    try {
      await page.goto(locale === 'de' ? '/map' : '/en/map', { waitUntil: 'commit' });
      await page.getByRole('search').locator('svg').first().tap();
      await expect(field).toBeFocused({ timeout: 2000 });
      await expect(field).toBeVisible();
      await page.keyboard.type('Gazzo');
      await expect(field).toHaveValue('Gazzo');
      await expect(page.getByRole('search')).toHaveCSS('outline-style', 'none');
      await expect(page.locator('[data-map-search-suggestions]')).toBeVisible();
      await expect(page.locator('[data-filter-chip-row]')).toBeHidden();
      await expect(page.locator('[data-sheet-handle]')).toBeInViewport();
    } finally {
      release();
    }
    // The opening suggestions are already usable. This test exercises the
    // React list after it has taken over the focused field and its draft.
    await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
    const result = page.locator('[data-map-search-suggestions]').getByText('Gazzo', { exact: true });
    await expect(result).toBeVisible();
    await expect(field).toHaveValue('Gazzo');
    await expect(field).toBeFocused();
    await result.tap();
    await expect(page.locator('[data-detail-root="restaurant"]')).toContainText('Gazzo');
  });
}

async function expectSearchPanel(page: Page, count: string | RegExp) {
  const label = page.locator('[data-search-count]');
  await expect(label).toHaveCSS('clip-path', 'inset(50%)');
  await expect(label).toHaveText(count);
  if (test.info().project.name === 'desktop') return;
  await expect(page.locator('[data-list-row]').first()).toBeInViewport({ ratio: 1 });
  await expect.poll(() => page.locator('[data-map-sheet]').evaluate(
    el => el.getBoundingClientRect().top / window.innerHeight
  )).toBeGreaterThan(0.33);
}

for (const locale of ['de', 'en']) {
  test(`submitted search reveals the first result and keeps the map usable (${locale})`, async ({ page }, info) => {
    const phone = info.project.name !== 'desktop';
    if (phone) await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: locale === 'en' ? 'reduce' : 'no-preference' });
    await page.goto(locale === 'de' ? '/map' : '/en/map');
    await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
    const sheetTop = () => page.locator('[data-map-sheet]').evaluate(el => el.getBoundingClientRect().top);
    const rest = await sheetTop();
    const field = page.getByRole('searchbox');
    await page.getByRole('search').locator('label').click();
    await field.fill('Pizza Neukölln');
    const reasons = page.locator('[data-map-search-suggestions]');
    await expect(reasons).toContainText(locale === 'de' ? 'Römische Pizza' : 'Roman pizza');
    await expect(reasons).toContainText(locale === 'de' ? 'Pizzafenster am Abend' : 'Evening pizza window');
    await expect(page.locator('[data-map-search-suggestions]')).toBeVisible();
    await expect(page.locator('[data-filter-chip-row]')).toBeHidden();
    if (phone) await expect.poll(sheetTop).toBeCloseTo(568 - 32, 0);
    else await expect(page.locator('[aria-controls="map-results-panel"]')).toHaveAttribute('aria-expanded', 'false');
    await field.press('Enter');
    const cards = page.locator('[data-list-row]');
    await expect(cards.first()).toContainText('Mater');
    await expectSearchPanel(page, locale === 'de' ? '4 Treffer' : '4 results');
    if (phone) {
      expect(await sheetTop()).toBeLessThan(rest);
      const pin = page.locator('[data-spot-pin][aria-label="Mater"]');
      await expect.poll(() => pin.evaluateAll(pins => pins.some(el => {
        const box = el.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          ?.closest('[data-spot-pin]') === el;
      }))).toBe(true);
      await page.locator('[data-filter-chip-row] button[value=price]').click();
      await page.locator('[data-filter-grid=price] [data-option="20"]').click();
      await expect.poll(() => cards.count()).toBeLessThan(4);
      const filtered = await cards.count();
      expect(filtered).toBeGreaterThan(0);
      await expect(page.locator('[data-search-count]')).toHaveText(
        locale === 'de' ? `${filtered} Treffer` : `${filtered} ${filtered === 1 ? 'result' : 'results'}`
      );
      await page.locator('[data-filter-chip-row]').getByRole('button', { name: /: (Preis|Price)$/ }).click();
      await expect(cards).toHaveCount(4);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(sheetTop).toBe(rest);
    } else {
      expect(await sheetTop()).toBe(rest);
    }
    await field.focus();
    await field.fill('Gazzo');
    await field.press('Enter');
    await expect(cards).toHaveCount(1);
    await expectSearchPanel(page, locale === 'de' ? '1 Treffer' : '1 result');
    await field.focus();
    await field.fill('zxyqzzabc');
    await field.press('Enter');
    await expect(page.locator('[data-sheet-content] [role="status"] button')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('[data-search-count]')).toBeEmpty();
    await page.locator('[data-sheet-content] [role="status"] button').click();
    await expect(cards.first()).toBeVisible();
  });
}

test('early Enter applies the map filter without navigation', async ({ page }) => {
  const release = await holdScripts(page);
  const documents: string[] = [];
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url());
  });
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await page.getByRole('search').locator('svg').first().click();
    await page.keyboard.type('Gazzo');
    await page.keyboard.press('Enter');
  } finally {
    release();
  }
  await expect(page.locator('[data-list-row]')).toHaveCount(1, { timeout: 8000 });
  await expect(page.locator('[data-list-row]')).toContainText('Gazzo');
  await expect(page).toHaveURL(/\/map\?q=Gazzo$/);
  expect(documents).toHaveLength(1);
  await expect(page.locator('input[name="map-search"]')).not.toBeFocused();
});

for (const flow of ['list', 'suggestion', 'term'] as const) {
  test(`early search accepts a ${flow} selection before hydration`, async ({ page }) => {
    const release = await holdScripts(page);
    const errors: string[] = [];
    let documents = 0;
    let requests = 0;
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++;
      if (new URL(request.url()).pathname === '/api/map-search') requests++;
    });
    const field = page.locator('input[name="map-search"]');
    const cards = page.locator('[data-list-row]');
    const suggestions = page.locator('[data-map-search-suggestions] button');
    const firstIds = () => cards.evaluateAll(rows => rows.slice(0, 3).map(row => row.getAttribute('data-list-row')));
    let selected: (string | null)[] = [];
    try {
      await page.goto(flow === 'term' ? '/en/map' : '/map', { waitUntil: 'commit' });
      await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
      await page.getByRole('search').locator('label').click();
      if (flow === 'term') {
        const initial = await firstIds();
        await field.fill('piz');
        await suggestions.getByText(/^pizza$/i).first().click();
        await expect(page).toHaveURL(/[?&]q=pizza/i);
        await expect(cards.first().getByRole('button').first()).toBeVisible();
        await expect(cards.first().locator('[data-spot-facts]')).toHaveCSS('display', 'grid');
        await expectSearchPanel(page, /^\d+ results$/);
        selected = await firstIds();
        expect(selected).toHaveLength(3);
        expect(selected).not.toEqual(initial);
      } else {
        await field.fill('Gazzo');
        const match = suggestions.getByText('Gazzo', { exact: true });
        await expect(match).toBeVisible();
        if (flow === 'suggestion') {
          if (test.info().project.name === 'desktop') await match.click();
          else await match.tap();
        } else {
          await field.press('Enter');
          await expect(cards).toHaveCount(1);
          await expect(cards).toContainText('Gazzo');
          await expect(cards.locator('.et-label-open, .et-label-closed')).toBeVisible();
          await expect(page).toHaveURL(/\?q=Gazzo$/);
          await cards.getByRole('button').first().click();
        }
        await expect(page.locator('[data-detail-root="preview"] h2')).toHaveText('Gazzo');
      }
    } finally {
      release();
    }
    if (flow === 'term') {
      await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
      await expect(field).toHaveValue(/^pizza$/i);
      await expect.poll(firstIds).toEqual(selected);
      await expectSearchPanel(page, /^\d+ results$/);
    } else {
      await expect(page.locator('[data-detail-root="restaurant"]')).toContainText('Gazzo');
    }
    expect(documents).toBe(1);
    expect(requests).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('early district list, empty state and dismissed suggestions survive handover', async ({ page }) => {
  const release = await holdScripts(page);
  const field = page.locator('input[name="map-search"]');
  const suggestions = page.locator('[data-map-search-suggestions]');
  const rows = page.locator('[data-list-row]');
  const district = page.locator('[data-filter-chip-row] button[value="bezirk"]');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
    await district.click();
    await page.locator('[data-filter-grid="bezirk"] button[data-option="Neukölln"]').click();
    await expect(rows.first()).toContainText('Neukölln');
    await page.getByRole('search').locator('label').click();
    await field.fill('xyzxyzzxyz');
    await expect(suggestions.getByRole('status')).toHaveText('Zum Entdecken');
    await expect(suggestions.getByRole('button')).toHaveCount(3);
    await field.press('Enter');
    const empty = page.locator('[data-first-results] [role="status"]');
    await expect(empty).toContainText('Zum Entdecken');
    await expect(field).toHaveValue('xyzxyzzxyz');
    await expect(page.locator('[data-first-results] [data-recommendation="discover"]')).toHaveCount(3);
    await empty.getByRole('button', { name: 'Suche löschen' }).click();
    await expect(field).toHaveValue('');
    await expect(rows.first()).toContainText('Neukölln');
    const first = (await rows.first().locator('h2').textContent())!;
    await rows.first().getByRole('button').first().click();
    const preview = page.locator('[data-detail-root="preview"]');
    await expect(preview.locator('h2')).toHaveText(first);
    await page.locator('[data-map-back]').click();
    await expect(preview).toHaveCount(0);
    await page.getByRole('search').locator('label').click();
    await field.fill('Gazzo');
    await expect(suggestions).toBeVisible();
    await field.press('ArrowDown');
    await expect(suggestions.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(suggestions).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await expect(suggestions).toHaveCount(0);
  await expect(field).toHaveValue('Gazzo');
  await expect(district).toContainText(/Neukölln/i);
});

test('a result held across the controller download opens the intended spot', async ({ page }) => {
  const release = await holdScripts(page);
  const input = page.locator('input[name="map-search"]');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
    await page.getByRole('search').locator('label').click();
    await input.fill('Gazzo');
    await input.press('Enter');
    const card = page.locator('[data-list-row]').filter({ hasText: 'Gazzo' }).getByRole('button').first();
    await card.scrollIntoViewIfNeeded();
    const rect = (await card.boundingBox())!;
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await input.evaluate(node => {
      const field = node as HTMLInputElement & { settleSearch: () => Promise<void> };
      const settle = field.settleSearch;
      field.settleSearch = () => {
        field.dataset.handoffStarted = '';
        return settle();
      };
    });
    await page.mouse.down();
    release();
    await expect(input).toHaveAttribute('data-handoff-started', '');
    // A long press extends past the idle interval for ordinary typing.
    await page.waitForTimeout(350);
    await expect(page.locator('[data-first-results] [data-list-row]')).toContainText('Gazzo');
    await page.mouse.up();
    await expect(page.locator('[data-detail-root="restaurant"] h2')).toContainText('Gazzo');
    await expect(page).toHaveURL(/[?&]r=gazzo(?:&|$)/);
  } finally {
    release();
  }
});

test('back from a magazine article restores its cover in the phone spot', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', 'The phone detail scrolls the window.');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/map?r=crapulix');
  const cover = page.locator('[data-detail-root="restaurant"] [data-magazine-cover]').first();
  await expect(cover).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await cover.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const top = () => cover.evaluate(node => node.getBoundingClientRect().top);
  const initial = await top();
  await cover.tap();
  await expect(page).toHaveURL(/\/news\//);
  await expect(page.locator('h1').first()).toBeVisible();
  await page.goBack();
  await expect(cover).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(async () => Math.abs(await top() - initial), { timeout: 5000 }).toBeLessThan(3);
});

for (const motion of ['reduce', 'no-preference'] as const) {
  test(`first phone pinch keeps fixed-size pins aligned without rewriting them (${motion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: motion });
    test.skip(!isMobile, 'Two-finger gestures need a touch surface.');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
    // Exercise the fixed-size raster fallback during two quick pinches.
    // Separate tests cover both timings of the vector handover.
    const streets = Promise.withResolvers<void>();
    await page.route('**/basemap/style*.json*', async route => {
      await streets.promise;
      await route.continue();
    });
    await page.goto('/map');
    const overview = page.locator('[data-overview-map]');
    await expect(page.locator('[data-opening-map]')).toHaveCount(0);
    await expect(overview.locator('[data-spot-pin]').first()).toBeVisible();
    const result = await overview.evaluate(async surface => {
      const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const x = 195, y = 220;
      const distance = (el: Element) => {
        const rect = el.getBoundingClientRect();
        return Math.hypot(rect.left + rect.width / 2 - x, rect.bottom - y);
      };
      const pins = [...surface.querySelectorAll('[data-spot-pin]')];
      const pin = pins.find(el => distance(el) > 40 && distance(el) < 120)!;
      const before = pin.getBoundingClientRect();
      const initialDistance = distance(pin);
      // The first batch can still be adding pins. Count rewrites of
      // already positioned controls, excluding first-time initialization.
      const plane = surface.querySelector('[data-zoom-plane]')!;
      const mounted = [...plane.children];
      let writes = 0;
      const observer = new MutationObserver(changes => { writes += changes.length; });
      for (const symbol of mounted) observer.observe(symbol, { attributeFilter: ['style'], subtree: true });
      const touch = (type: string, radius: number) => {
        const touches = radius ? [-1, 1].map(side => ({ clientX: x + side * radius, clientY: y })) : [];
        const event = new Event(type, { bubbles: true, cancelable: true });
        surface.dispatchEvent(Object.assign(event, { touches }));
      };
      touch('touchstart', 60);
      for (const radius of [65, 75, 90]) {
        touch('touchmove', radius);
        await frame();
      }
      await frame();
      const after = pin.getBoundingClientRect();
      const drift = Math.abs(distance(pin) - 1.5 * initialDistance);
      observer.disconnect();
      // On release Leaflet can immediately cull out-of-bounds symbols.
      const retained = mounted.every(symbol => symbol.parentElement === plane);
      touch('touchend', 0);
      // Start the next pinch on the very next frame, inside Leaflet's
      // transition timeout. The second pinch must build on the first.
      await frame();
      touch('touchstart', 60);
      touch('touchmove', 90);
      await frame();
      await frame();
      const secondDrift = Math.abs(distance(pin) - 2.25 * initialDistance);
      const rect = pin.getBoundingClientRect();
      touch('touchend', 0);
      return {
        retained, writes, drift, secondDrift, widthChange: Math.abs(after.width - before.width),
        id: pin.getAttribute('data-spot-pin'), x: rect.left + rect.width / 2, y: rect.bottom,
      };
    });
    streets.resolve();
    expect(result.retained).toBe(true);
    expect(result.writes).toBe(0);
    expect(result.drift).toBeLessThan(2);
    expect(result.widthChange).toBeLessThan(0.1);
    expect(result.secondDrift).toBeLessThan(3);
    await expect(overview).toHaveCount(0);
    const streetPin = page.locator(`.maplibregl-marker [data-spot-pin="${result.id}"]`);
    await expect(streetPin).toBeVisible();
    const point = await streetPin.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.bottom };
    });
    expect(Math.hypot(point.x - result.x, point.y - result.y)).toBeLessThan(3);
  });
}

for (const timing of ['before pinch', 'during pinch'] as const) {
  test(`the first pinch draws vector streets and tracks fingers before release (${timing})`, async ({ isMobile, page }) => {
    test.skip(!isMobile, 'Two-finger zoom uses a touch surface.');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
    const streets = Promise.withResolvers<void>();
    await page.route('**/basemap/style*.json*', async route => {
      await streets.promise;
      await route.continue();
    });
    await page.goto('/map');
    const overview = page.locator('[data-overview-map]');
    const canvas = page.locator('.maplibregl-canvas');
    const prepared = timing === 'before pinch';
    const pin = overview.locator('[data-spot-pin]').first();
    await expect(pin).toBeVisible();
    if (prepared) {
      // A settled map must take over without input, preserving a focused pin.
      const initial = await pin.evaluate(el => {
        const order = getComputedStyle(el).zIndex;
        el.focus({ preventScroll: true });
        const rect = el.getBoundingClientRect();
        return { id: el.dataset.spotPin, x: rect.left + rect.width / 2, y: rect.bottom, order };
      });
      streets.resolve();
      await expect(canvas).toBeVisible();
      await expect(overview).toHaveCount(0);
      await expect(page.locator('[inert] .maplibregl-canvas')).toHaveCount(0);
      const readyPin = page.locator(`.maplibregl-marker [data-spot-pin="${initial.id}"]`);
      await expect(readyPin).toBeFocused();
      await canvas.focus();
      const aligned = await readyPin.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.bottom, order: getComputedStyle(el.parentElement!).zIndex };
      });
      expect(Math.hypot(initial.x - aligned.x, initial.y - aligned.y)).toBeLessThan(2);
      expect(aligned.order).toBe(initial.order);
    }
    const surface = prepared ? canvas : overview;
    const touch = (type: string, radius: number) => surface.evaluate((target, { type, radius }) => {
      const touches = radius ? [-1, 1].map((side, identifier) => ({ target, identifier, clientX: 195 + side * radius, clientY: 210 })) : [];
      target.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches, targetTouches: touches, changedTouches: touches }));
    }, { type, radius });
    await touch('touchstart', 50);
    await touch('touchmove', 75);
    if (!prepared) streets.resolve();
    await surface.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    await expect(canvas).toBeVisible();
    if (!prepared) await expect(overview).toHaveCSS('opacity', '0');
    // Track a point away from the pinch centre through another zoom step.
    const markers = page.locator('.maplibregl-marker [data-spot-pin]');
    const point = await markers.evaluateAll(nodes => nodes.map(node => {
      const { left, width, bottom } = node.getBoundingClientRect();
      return { id: node.getAttribute('data-spot-pin'), r: Math.hypot(left + width / 2 - 195, bottom - 210) };
    }).find(pin => pin.r > 45 && pin.r < 100));
    expect(point).toBeDefined();
    const marker = page.locator(`.maplibregl-marker [data-spot-pin="${point!.id}"]`);
    const distance = () => marker.evaluate(node => {
      const { left, width, bottom } = node.getBoundingClientRect();
      return Math.hypot(left + width / 2 - 195, bottom - 210);
    });
    await touch('touchmove', 100);
    await expect.poll(async () => Math.abs(await distance() - point!.r * 100 / 75)).toBeLessThan(3);
    const held = await distance();
    // Let any native pinch inertia expire while the fingers are still down.
    if (prepared) await page.waitForTimeout(200);
    await touch('touchend', 0);
    await expect(overview).toHaveCount(0);
    await expect(canvas).toBeVisible();
    expect(Math.abs(await distance() - held)).toBeLessThan(2);
  });
}

test.describe('high-density phone', () => {
  test.use({ deviceScaleFactor: 3, viewport: { width: 390, height: 844 } });

  test('a native pinch moves the streets at 2x and restores 3x after release', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Native touch input via Chromium DevTools.');
    await page.addInitScript(() => {
      localStorage.setItem('eatthis:map-location-welcome', '1');
      Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    });
    await page.goto('/map');
    const canvas = page.locator('.maplibregl-canvas');
    await expect(canvas).toHaveAttribute('width', '1170');
    // The hidden canvas can reach full density before it owns touch input.
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
    await expect(canvas).toBeVisible();
    const client = await page.context().newCDPSession(page);
    const fingers = (radius: number) => [{ x: 195 - radius, y: 236, id: 0 }, { x: 195 + radius, y: 236, id: 1 }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(45) });
    for (let radius = 50; radius <= 110; radius += 5) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(radius) });
    }
    await expect(canvas).toHaveAttribute('width', '780');
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByText('In diesem Bereich suchen', { exact: true })).toBeVisible();
    await expect(canvas).toHaveAttribute('width', '1170');
  });
});

test('phone vector zoom responds before hydration without loading a bitmap centre', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'The vector opening column covers portrait phones.');
  await page.setViewportSize({ width: 390, height: 844 });
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  const tiles: string[] = [];
  page.on('request', request => {
    if (/\/basemap\/overview\/.*\.webp/.test(request.url())) tiles.push(request.url());
  });
  try {
    const pins = page.waitForResponse(response => response.url().includes('/pics/map/zoom-pins.webp'));
    const vector = page.waitForResponse(response => response.url().includes('phone-vector.svg.gz'));
    await page.goto('/map', { waitUntil: 'commit' });
    const plane = page.locator('[data-opening-plane]');
    await expect(plane).toHaveAttribute('data-input-ready', '');
    expect((await vector).headers()['content-type']).toContain('image/svg+xml');
    await (await pins).finished();
    await page.waitForFunction(() => performance.getEntriesByType('resource')
      .some(entry => entry.name.includes('/pics/map/zoom-pins.webp')));
    const before = await plane.evaluate(el => {
      const surface = el.parentElement!;
      const column = el.querySelector('[data-phone-artwork]')!;
      const label = el.querySelector('[data-kind="city"]')!;
      const start = column.getBoundingClientRect().width;
      const font = label.getBoundingClientRect().height;
      for (const [type, radius] of [['pointerdown', 45], ['pointermove', 90]] as const) {
        for (const side of [-1, 1]) {
          surface.dispatchEvent(new PointerEvent(type, {
            bubbles: true, pointerId: 2 + side, pointerType: 'touch',
            clientX: 195 + side * radius, clientY: 215, buttons: 1,
          }));
        }
      }
      return {
        ratio: column.getBoundingClientRect().width / start,
        labelChange: label.getBoundingClientRect().height - font,
      };
    });
    const canvas = page.locator('[data-zoom-pins]');
    await expect(canvas).toBeVisible();
    expect(await canvas.evaluate((el: HTMLCanvasElement) =>
      el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
        .some((value, i) => i % 4 === 3 && value > 0))).toBe(true);
    expect(before.ratio).toBeCloseTo(2, 2);
    expect(before.labelChange).toBeCloseTo(0, 1);
    await expect(page.locator('.leaflet-container,.maplibregl-canvas')).toHaveCount(0);
    await expect(page.locator('[data-opening-tiles]')).toBeHidden();
    expect(tiles).toEqual([]);
    await plane.evaluate(el => {
      for (const pointerId of [1, 3]) el.dispatchEvent(new PointerEvent('pointerup', { pointerId, bubbles: true }));
    });
    await expect(canvas).toBeHidden();
    const pin = plane.locator('[data-opening-pin]').first();
    await expect(pin).toBeVisible();
    await expect(pin).toHaveCSS('pointer-events', 'auto');
  } finally {
    held.resolve();
  }
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
});

test('a pin held while streets arrive receives the click on release', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Automatic street handover runs on phones.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  const release = Promise.withResolvers<void>();
  await page.route('**/basemap/style*.json*', async route => {
    await release.promise;
    await route.continue();
  });
  const overview = page.locator('[data-overview-map]');
  try {
    await page.goto('/map', { waitUntil: 'domcontentloaded' });
    await expect(overview.locator('[data-spot-pin]').first()).toBeVisible();
    const point = await overview.evaluate(root => {
      for (const pin of root.querySelectorAll('[data-spot-pin]')) {
        // A shifted logo can sit away from its geographic button centre.
        const rect = pin.querySelector('img')!.getBoundingClientRect();
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        if (x < 32 || x > 358 || y < 100 || y > 490) continue;
        if (document.elementFromPoint(x, y)?.closest('[data-spot-pin]') === pin) {
          return { x, y, name: pin.getAttribute('aria-label')! };
        }
      }
      throw Error('No visible pin');
    });
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    release.resolve();
    await expect(page.locator('[inert] .maplibregl-marker [data-spot-pin]').first()).toBeAttached();
    await expect(overview).toBeVisible();
    await page.mouse.up();
    await expect(page.locator('[data-spot-preview] strong')).toHaveText(point.name);
    await page.locator('[data-preview-open]').click();
    await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(point.name);
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  } finally {
    release.resolve();
  }
});

test('result counts are announced without a visible label and a single result keeps its name accessible', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone filter bar');
  await page.goto('/map?cat=dinner');
  const count = page.locator('[data-search-count]');
  await expect(count).toHaveAttribute('aria-live', 'polite');
  await expect(count).toHaveCSS('clip-path', 'inset(50%)');
  await expect(count).toHaveText(/^\d+ Treffer$/);
  await expect(page.locator('[data-reset-filters]')).toBeHidden();
  await page.goto('/map?q=Gazzo');
  await expect(count).toHaveText('1 Treffer');
  const pin = page.locator('[data-spot-pin]:not([inert] *)').first();
  await expect(pin).toHaveAccessibleName('Gazzo');
  await expect(pin).toHaveText('');
});

test('filter counts and reset keep the search through delayed hydration', async ({ page }, info) => {
  const phone = info.project.name !== 'desktop';
  if (phone) await page.setViewportSize({ width: 320, height: 568 });
  const release = await holdScripts(page);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const field = page.getByRole('searchbox');
  const cards = page.locator('[data-list-row]');
  const reset = page.locator('[data-reset-filters]');
  const chip = (name: string) => page.locator(`[data-filter-chip-row] button[value="${name}"]`);
  const grid = (name: string) => page.locator(`[data-filter-grid="${name}"]`);
  let prices: string[] = [];
  let total = 0;
  let subset = 0;
  try {
    await page.goto('/en/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
    await page.getByRole('search').locator('label').click();
    await field.fill('Pizza Neukölln');
    await field.press('Enter');
    await expect(cards.first()).toContainText('Mater');
    total = await cards.count();
    await chip('price').click();
    const price = grid('price');
    await expect(price).toBeVisible();
    await expect(price.locator('[data-option=""] [data-option-count]')).toHaveText(String(total));
    prices = await price.locator('[data-option-count]').allTextContents();
    const option = price.locator('[data-option="20"]');
    subset = parseInt(await option.locator('[data-option-count]').innerText(), 10);
    expect(subset).toBeGreaterThan(0);
    expect(subset).toBeLessThan(total);
    await option.click();
    await expect(cards).toHaveCount(subset);
    await expect(reset).toBeHidden();
    const railTop = () => page.locator('[data-filter-chip-row]').evaluate((row: HTMLElement) => row.offsetTop);
    const offset = await railTop();
    await chip('bezirk').click();
    await grid('bezirk').locator('[data-option="Neukölln"]').click();
    await expect(reset).toBeVisible();
    expect(await railTop()).toBe(offset);
    await reset.click();
    await expect(cards).toHaveCount(total);
    await expect(field).toHaveValue('Pizza Neukölln');
    await chip('price').click();
    await option.click();
    await chip('category').click();
    await expect(grid('category').locator('[data-option=""] [data-option-count]')).toHaveText(String(subset));
    await expect(grid('category').locator('[data-option=pizza] [data-option-count]')).toHaveText(/^\d+$/);
    await expect(grid('category').locator('[data-option=pizza]')).toHaveAccessibleName(/^Pizza \d+ Spots?$/);
    await expect(grid('category').locator('button:disabled [data-option-count]').first()).toBeHidden();
  } finally {
    release();
  }
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await expect(grid('category').locator('[data-option=""] [data-option-count]')).toHaveText(String(subset));
  await page.keyboard.press('Escape');
  await expect(chip('category')).toBeFocused();
  await chip('price').click();
  await expect(grid('price').locator('[data-option-count]')).toHaveText(prices);
  await page.keyboard.press('Escape');
  await chip('bezirk').click();
  await grid('bezirk').locator('[data-option="Neukölln"]').click();
  await expect(reset).toBeInViewport({ ratio: 0.99 });
  await expect(reset).toHaveCSS('font-size', '12px');
  await expect(page.locator('[data-search-count]')).toHaveCSS('clip-path', 'inset(50%)');
  await expect(page.locator('[data-search-count]')).toHaveText(subset === 1 ? '1 result' : `${subset} results`);
  await reset.click();
  await expect(reset).toBeHidden();
  await expect(cards).toHaveCount(total);
  await expect(field).toHaveValue('Pizza Neukölln');
  await expect.poll(() => [...new URL(page.url()).searchParams]).toEqual([['q', 'Pizza Neukölln']]);
  expect(errors).toEqual([]);
});

test('suggested spots can be opened and closed without replacing the search', async ({ page }) => {
  await page.goto('/en/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await page.getByRole('search').locator('label').click();
  const field = page.getByRole('searchbox');
  await field.fill('Pizzzzza');
  const menu = page.locator('[data-map-search-suggestions]');
  await expect(menu.getByRole('status')).toHaveText('Similar spots');
  await expect(menu.getByRole('button')).toHaveCount(3);
  await field.press('Enter');
  const suggested = page.locator('[data-recommendation="related"]');
  await expect(suggested).toHaveCount(3);
  await expect(page.locator('[data-search-count]')).toBeEmpty();
  await expect(page.locator('[data-spot-pin]')).toHaveCount(0);
  await suggested.first().getByRole('button').first().click();
  await page.locator('[data-map-back][aria-label="Close details and return to list"]').click();
  await expect(suggested.first()).toBeInViewport();
  await expect(field).toHaveValue('Pizzzzza');
  expect(new URL(page.url()).searchParams.get('q')).toBe('Pizzzzza');
});

test('short results stop at the last spot or recommendation', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 390, height: 780 });
  for (const query of ['Gazzo', 'Gazzo&price=100']) {
    await page.goto('/map?q=' + query);
    const last = page.locator(query === 'Gazzo'
      ? '[data-list-slug="gazzo"]'
      : '[data-recommendation="outside"][data-list-slug="gazzo"]');
    await expect(last).toBeVisible();
    if (isMobile && query === 'Gazzo') await page.locator('[data-sheet-handle]').tap();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => last.evaluate(el => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      const bottom = el.closest('[data-map-sheet]')!.getBoundingClientRect().bottom;
      return Math.abs(Math.min(bottom, window.innerHeight) - el.getBoundingClientRect().bottom);
    })).toBeLessThan(24);
    if (isMobile) {
      await page.locator('[data-sheet-handle]').tap();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(2);
    }
  }
});

test('a query with no matches clears in one tap and keeps the selected filters', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/map?q=Pizzzzza&bezirk=neukoelln&price=20');
  const clear = page.locator('[data-sheet-content] [role="status"]').getByRole('button', { name: 'Suche löschen' });
  await expect(clear).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator('[data-alternatives] h3')).toHaveText('Ähnliche Spots');
  await expect(page.locator('[data-recommendation="related"]').first()).toContainText('Neukölln');
  await clear.click();
  await expect(page.locator('[data-recommendation]')).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams))
    .toEqual({ bezirk: 'neukoelln', price: '20' });
  await expect(page.locator('[data-list-row]').first()).toContainText('Neukölln');
});

test('a matching query survives when two filters must be removed', async ({ page }) => {
  await page.goto('/en/map?q=Gazzo&bezirk=mitte&price=100');
  const reset = page.locator('[data-sheet-content] [role="status"]').getByRole('button', { name: 'Clear all filters' });
  await expect(page.locator('[data-alternatives] h3')).toHaveText('Matches outside your filters');
  await expect(page.locator('[data-recommendation]')).toContainText('Gazzo');
  await reset.click();
  await expect(page.getByRole('searchbox')).toHaveValue('Gazzo');
  await expect(page.locator('[data-list-row]').first()).toContainText('Gazzo');
  await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ q: 'Gazzo' });
});

test('one filter restores the promised results, preserving search and district', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/map?q=Pizza&bezirk=neukoelln&price=100');
  const remedy = page.locator('[data-relax-filter="price"]');
  await expect(remedy).toHaveAccessibleName('Preisfilter entfernen');
  await expect(remedy).toBeInViewport({ ratio: 0.99 });
  const title = page.locator('[data-recovery] h3');
  await expect(title).toHaveText(/^\d+ Treffer ohne Preisfilter$/);
  const expected = parseInt(await title.innerText(), 10);
  expect(expected).toBeGreaterThan(0);
  const alternatives = page.locator('[data-recommendation="outside"]');
  await expect(alternatives).toHaveCount(Math.min(expected, 3));
  for (const card of await alternatives.all()) await expect(card).toContainText('Neukölln');
  await remedy.click();
  await expect(page.getByRole('searchbox')).toHaveValue('Pizza');
  await expect(page.locator('[data-search-count]')).toHaveText(`${expected} Treffer`);
  await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams))
    .toEqual({ q: 'Pizza', bezirk: 'neukoelln' });
  await expect(page.locator('[data-list-row]').first()).toBeVisible();
});

test('early price recovery survives controller startup', async ({ page }) => {
  const release = await holdScripts(page);
  try {
    await page.goto('/en/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
    await page.locator('[data-filter-chip-row] button[value="price"]').click();
    await page.locator('[data-filter-grid=price] [data-option="100"]').click();
    await page.getByRole('search').locator('label').click();
    const field = page.getByRole('searchbox');
    await field.fill('Gazzo');
    await field.press('Enter');
    await expect(page.locator('[data-first-results] [data-recovery] h3')).toHaveText('1 result without the price filter');
    await page.getByRole('button', { name: 'Remove price filter' }).click();
    await expect(page.locator('[data-list-row]').first()).toContainText('Gazzo');
  } finally {
    release();
  }
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue('Gazzo');
  await expect(page.locator('[data-list-row]').first()).toContainText('Gazzo');
  await expect.poll(() => new URL(page.url()).searchParams.has('price')).toBe(false);
});

test('spot detail shows current opening information on the photo and keeps the timetable', async ({ page }) => {
  await page.goto('/map?r=gazzo');
  const detail = page.locator('[data-detail-root=restaurant]');
  await expect(detail.locator('[data-spot-cover] [data-spot-status]')).toHaveText(
    /^(Geöffnet · Schließt \d{1,2}:\d{2}|Geschlossen( · Öffnet (\S+ )?\d{1,2}:\d{2})?)$/
  );
  const timetable = detail.locator('details').filter({ has: page.locator('dl[aria-label="Öffnungszeiten"]') });
  const summary = timetable.locator('summary');
  await expect(summary).toHaveText('Öffnungszeiten');
  await expect(summary).toHaveCSS('justify-content', /^(flex|flow)-start$/);
  await expect(summary).toHaveCSS('gap', '8px');
  const address = detail.locator('a[href*="maps/search"]');
  await expect(address).toHaveCSS('text-align', 'left');
  const facts = detail.locator('[data-detail-hero] [data-spot-facts]');
  await expect(facts).toBeVisible();
  const left = (await facts.boundingBox())!.x;
  for (const line of [summary, address]) {
    const start = await line.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().left;
    });
    expect(Math.abs(start - left)).toBeLessThan(1);
  }
  const route = detail.getByRole('button', { name: 'Route', exact: true });
  await expect(route.locator('svg')).toHaveCount(0);
  const button = (await route.boundingBox())!;
  const label = (await summary.boundingBox())!;
  const street = (await address.boundingBox())!;
  expect(button.x).toBeCloseTo(street.x, 0);
  expect(button.y).toBeGreaterThanOrEqual(street.y + street.height - 1);
  expect(label.y).toBeGreaterThanOrEqual(button.y + button.height - 1);
  expect(label.width).toBeCloseTo((await facts.boundingBox())!.width, 0);
  await expect(timetable.locator('dl')).toBeHidden();
  await timetable.locator('summary').click();
  await expect(timetable.locator('dl')).toBeVisible();
  expect((await timetable.locator('dl').boundingBox())!.width).toBeCloseTo(label.width, 0);
  await timetable.locator('summary').click();
  await expect(timetable.locator('dl')).toBeHidden();
});

test('spot detail aligns a lone share icon with the left text edge', async ({ page }) => {
  const description = 'Spot ohne Kontaktlinks';
  await page.route('**/api/restaurant-detail/gazzo', route => route.fulfill({ json: { description } }));
  await page.goto('/map?r=gazzo');
  const detail = page.locator('[data-detail-root=restaurant]');
  await expect(detail.getByText(description, { exact: true })).toBeVisible();
  const share = detail.getByRole('button', { name: 'Teilen', exact: true });
  const icon = (await share.locator('svg').boundingBox())!;
  const facts = (await detail.locator('[data-detail-hero] [data-spot-facts]').boundingBox())!;
  expect(Math.abs(icon.x - facts.x)).toBeLessThan(3);
});

test('spot detail keeps contact icons accessible and only shows available menu actions', async ({ page }) => {
  await page.goto('/map?r=gazzo');
  const detail = page.locator('[data-detail-root=restaurant]');
  await expect(detail.getByRole('link', { name: 'Speisekarte', exact: true })).toBeVisible();
  await expect(detail.getByRole('link', { name: 'Reservieren', exact: true })).toHaveCount(0);
  for (const name of ['Anrufen', 'Website', 'Instagram', 'Teilen']) {
    const action = detail.getByRole(name === 'Teilen' ? 'button' : 'link', { name, exact: true });
    await expect(action.locator('svg')).toBeVisible();
    const box = (await action.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  const share = (await detail.getByRole('button', { name: 'Teilen', exact: true }).locator('svg').boundingBox())!;
  const hours = (await detail.locator('summary').first().boundingBox())!;
  expect(Math.abs(share.x + share.width - hours.x - hours.width)).toBeLessThan(3);
  await page.goto('/en/map?r=schneeweiss');
  const menu = detail.getByRole('link', { name: 'Menu', exact: true });
  const reserve = detail.getByRole('link', { name: 'Reserve', exact: true });
  for (const link of [menu, reserve]) {
    await expect(link).toHaveCSS('background-image', 'none');
    await expect(link).toHaveAttribute('target', '_blank');
  }
  const first = (await menu.boundingBox())!;
  const second = (await reserve.boundingBox())!;
  expect(first.y).toBeCloseTo(second.y, 0);
  expect(first.x + first.width).toBeLessThan(second.x);
  expect(second.x + second.width - first.x).toBeLessThan(200);
  await expect(detail.getByRole('button', { name: 'Share', exact: true })).toBeVisible();
});

for (const action of ['reset', 'expand', 'heart'] as const) {
  test(`search link accepts an early ${action} before the map controller loads`, async ({ page, isMobile }) => {
    test.skip(action === 'expand' && !isMobile, 'Only phones have a sheet handle');
    if (isMobile) await page.setViewportSize({ width: 390, height: 780 });
    const release = Promise.withResolvers<void>();
    await page.route('**/_next/static/chunks/map-controller*.js*', async route => {
      await release.promise;
      await route.continue();
    });
    try {
      await page.goto('/map?q=Gazzo' + (action === 'reset' ? '&bezirk=mitte&price=100' : ''), { waitUntil: 'commit' });
      await page.waitForFunction(() => performance.getEntriesByType('resource').some(
        entry => entry.name.includes('/map-input.js')
      ));
      if (action === 'reset') await page.locator('[data-alternatives] button').click();
      else if (action === 'heart') await page.locator('[data-list-heart]').first().click();
      else await page.locator('[data-sheet-handle]').tap();
    } finally {
      release.resolve();
    }
    await expect(page).toHaveURL(/\/map\?q=Gazzo$/);
    await expect(page.locator('[data-recommendation]')).toHaveCount(0);
    if (action === 'expand') await expect(page.locator('[data-list-slug="gazzo"]')).toBeInViewport({ ratio: 0.99 });
    if (action === 'heart') {
      await expect(page.locator('[data-login-panel]')).toBeVisible();
      await expect(page.locator('[data-detail-root]')).toHaveCount(0);
    }
  });
}

test('closing a phone pin restores its position on the original street canvas immediately', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Phone map return.');
  await page.setViewportSize({ width: 390, height: 780 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/map', { waitUntil: 'domcontentloaded' });
  const canvas = page.locator('.maplibregl-canvas');
  await expect(canvas).toBeVisible();
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  const original = await canvas.elementHandle();
  const first = await page.locator('[data-pin-pane] [data-spot-pin]').evaluateAll(pins => {
    for (const pin of pins) {
      const rect = pin.querySelector('img')!.getBoundingClientRect();
      const x = Math.round(rect.x + rect.width / 2), y = Math.round(rect.y + rect.height / 2);
      if (x > 40 && x < 145 && y > 115 && y < 430 && document.elementFromPoint(x, y)?.closest('[data-spot-pin]') === pin
        && document.elementsFromPoint(x, y).filter(el => el.matches('[data-spot-pin]')).length === 1) {
        return { x, y, id: pin.getAttribute('data-spot-pin') };
      }
    }
    throw Error('No visible pin away from the screen centre');
  });
  const pin = page.locator(`[data-pin-pane] [data-spot-pin="${first.id}"]`);
  await page.mouse.click(first.x, first.y);
  const preview = page.locator('[data-spot-preview]');
  await expect(preview).toHaveAttribute('data-spot-preview', first.id!);
  await expect(pin).toHaveAttribute('data-list-preview', '');
  await pin.click({ trial: true });
  const before = (await pin.boundingBox())!;
  await page.locator('[data-preview-open]').click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => pin.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return Math.abs(rect.x + rect.width / 2 - innerWidth / 2);
  })).toBeLessThan(2);
  await page.locator('[data-map-back][aria-label="Details schließen und zurück zur Karte"]').click();
  await expect(page.locator('[data-detail-root=restaurant]')).toHaveCount(0);
  await expect(preview).toHaveAttribute('data-spot-preview', first.id!);
  await expect.poll(async () => {
    const rect = (await pin.boundingBox())!;
    return Math.hypot(rect.x - before.x, rect.y - before.y);
  }).toBeLessThan(2);
  expect(await original.evaluate(node => node === document.querySelector('.maplibregl-canvas'))).toBe(true);
});

test('returning to a search keeps the active pin below the preview after the camera settles', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile, 'Phone preview over the matched pins.');
  await page.setViewportSize({ width: 417, height: 804 });
  await page.emulateMedia({ reducedMotion: browserName === 'webkit' ? 'reduce' : 'no-preference' });
  await page.goto('/map?q=Pizza+Neuk%C3%B6lln');
  const pin = page.locator('[data-pin-pane] [data-spot-pin][aria-label*="Gazzo"]');
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  await expect(pin).toBeVisible();
  await expect.poll(async () => (await pin.boundingBox())!.y).toBeLessThan(160);
  await pin.press('Enter');
  const preview = page.locator('[data-preview-open]');
  await expect(preview).toBeVisible();
  const clearance = () => pin.locator('img').evaluate(el =>
    el.getBoundingClientRect().top - document.querySelector('[data-spot-preview]')!.getBoundingClientRect().bottom
  );
  await expect.poll(clearance).toBeGreaterThan(6);
  for (const browserBack of [false, true]) {
    await preview.click();
    const close = page.locator('[data-restaurant-bar] [data-map-back]');
    await expect(close).toBeVisible();
    if (browserBack) await page.goBack();
    else await close.click();
    await expect(preview).toBeVisible();
    // The delayed search fit (300 ms) and its flight (500 ms) must not undo the return.
    await page.waitForTimeout(900);
    expect(await clearance()).toBeGreaterThan(6);
    await expect(page.getByRole('searchbox')).toHaveValue('Pizza Neukölln');
  }
});

test('list preview follows a visible row without selecting it or changing the URL', async ({ page, isMobile }) => {
  await page.goto('/map?cat=dinner&bezirk=mitte');
  const first = page.locator('[data-list-row]').first();
  const second = page.locator('[data-list-row]').nth(1);
  const surface = isMobile ? '[data-pin-pane]' : '[data-overview-map]';
  await expect(page.locator(`${surface} [data-spot-pin]`).first()).toBeVisible();
  const pin = (id: string) => page.locator(`${surface} [data-spot-pin="${id}"]`);
  const id = (await first.getAttribute('data-list-row'))!;
  const next = (await second.getAttribute('data-list-row'))!;
  await expect(pin(id)).toBeVisible();
  const href = page.url();
  if (isMobile) {
    await page.evaluate(() => window.scrollBy(0, innerHeight * 0.3));
  } else {
    await first.hover();
  }
  await expect(pin(id)).toHaveAttribute('data-list-preview', '');
  await expect(pin(id)).toHaveAttribute('aria-pressed', 'false');
  if (isMobile) {
    await second.evaluate(row => {
      const header = document.querySelector('[data-sheet-grab-zone]')!;
      window.scrollBy(0, row.getBoundingClientRect().top - header.clientHeight - 72);
    });
  } else {
    await second.getByRole('button').first().focus();
  }
  await expect(pin(next)).toHaveAttribute('data-list-preview', '');
  await expect(pin(id)).not.toHaveAttribute('data-list-preview', '');
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
  expect(page.url()).toBe(href);
});

test('location shows a separate distance and directions share only the destination', async ({ page, context }) => {
  await context.setGeolocation({ latitude: 52.5282, longitude: 13.4024 });
  await context.grantPermissions(['geolocation']);
  await page.goto('/map?cat=dinner&bezirk=mitte');
  const first = page.locator('[data-list-row]').first();
  const distance = first.locator('[data-spot-distance]');
  await expect(distance).toHaveText(/\d+\s*(km|m)/);
  const label = await distance.textContent();
  const badge = (await distance.boundingBox())!;
  const name = (await first.locator('h2').boundingBox())!;
  const facts = (await first.locator('[data-spot-facts]').boundingBox())!;
  expect(badge.y + badge.height).toBeLessThan(name.y);
  expect(badge.y + badge.height).toBeLessThan(facts.y);
  await first.getByRole('button').first().click();
  const detail = page.locator('[data-detail-root="restaurant"]');
  await expect(detail.locator('[data-spot-distance]')).toHaveText(label!);
  const route = detail.getByRole('button', { name: 'Route', exact: true });
  await route.click();
  const chooser = page.locator('[data-route-chooser]');
  const url = new URL((await chooser.getByRole('link', { name: 'Google Maps' }).getAttribute('href'))!);
  const apple = new URL((await chooser.getByRole('link', { name: 'Apple Karten' }).getAttribute('href'))!);
  expect(apple.hostname).toBe('maps.apple.com');
  expect(apple.pathname).toBe('/directions');
  expect([...apple.searchParams.keys()]).toEqual(['destination']);
  expect(apple.searchParams.get('destination')).toBe(url.searchParams.get('destination'));
  await page.keyboard.press('Escape');
  await expect(chooser).toHaveCount(0);
  expect(url.pathname).toBe('/maps/dir/');
  expect([...url.searchParams.keys()]).toEqual(['api', 'destination']);
  expect(url.searchParams.get('destination')).toMatch(/^52\.\d+,13\.\d+$/);
  await expect(detail.locator('a[href*="maps/search"]')).toBeVisible();
  const hours = detail.locator('summary').filter({ hasText: 'Öffnungszeiten' });
  await hours.click();
  await expect(detail.locator('details[open] dl')).toBeVisible();
  await expect(route).toBeVisible();
});

test('area search is explicit and clearing it keeps the selected filters', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?cat=dinner&bezirk=mitte');
  const count = page.locator('[data-search-count]');
  await expect(page.locator('[data-filter-chip-row] button[value=bezirk]')).toHaveText('Mitte');
  await expect(count).toContainText('Treffer');
  const before = await count.innerText();
  await expect(page.locator('[data-area-action]')).toHaveCount(0);
  // Drag the initial map. Desktop search starts on the interactive overview.
  await expect(page.locator(isMobile ? '.maplibregl-canvas' : '[data-overview-map]')).toBeVisible();
  await expect(page.locator('[data-opening-plane]')).toHaveCount(0);
  const x = isMobile ? 55 : 130;
  await page.mouse.move(x, 160);
  await page.mouse.down();
  await page.mouse.move(x + (isMobile ? 280 : 610), 295, { steps: 18 });
  await page.mouse.up();
  const action = page.locator('[data-area-action=search]');
  await expect(action).toBeVisible();
  await expect(count).toHaveText(before);
  await action.click();
  await expect(page.locator('[data-area-action=clear]')).toHaveText('Alle anzeigen');
  await expect(page.locator('[data-filter-chip-row] > button')).toHaveCount(0);
  await expect(count).not.toHaveText(before);
  await page.mouse.move(x, 210);
  await page.mouse.down();
  await page.mouse.move(x + 110, 250, { steps: 10 });
  await page.mouse.up();
  await expect(action).toBeVisible();
  await page.locator('[data-area-action=clear]').click();
  await expect(count).toHaveText(before);
  await expect(page.locator('[data-area-action=clear]')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('cat')).toBe('dinner');
  expect(new URL(page.url()).searchParams.get('bezirk')).toBe('mitte');
});

test('plain map visit resumes filters and list depth while targeted links win', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?cat=dinner&bezirk=mitte');
  const port = page.locator('[data-sheet-content]');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await port.evaluate((el, phone) => (phone ? window : el).scrollTo({ top: 490, behavior: 'instant' }), isMobile);
  const depth = () => port.evaluate((el, phone) => phone ? window.scrollY : el.scrollTop, isMobile);
  await expect.poll(depth).toBeCloseTo(490, -1);
  await page.goto('/map');
  await expect(page).toHaveURL(/cat=dinner/);
  await expect(page).toHaveURL(/bezirk=mitte/);
  await expect.poll(depth).toBeCloseTo(490, -1);
  await page.goto('/map?r=volk');
  await expect(page.locator('[data-detail-root=restaurant] h2').first()).toHaveText(/volk/i);
  expect(new URL(page.url()).searchParams.has('cat')).toBe(false);
});

test('pin preview closes with Escape and keeps the original map URL', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?cat=dinner');
  const surface = isMobile ? '[data-pin-pane]' : '[data-overview-map]';
  const pin = page.locator(surface + ' [data-spot-pin]:not([inert] *)').first();
  await expect(pin).toBeVisible();
  const id = await pin.getAttribute('data-spot-pin');
  await pin.press('Enter');
  await expect(page.locator('[data-preview-open]')).toBeFocused();
  await expect(page.locator('[data-preview-route]')).toBeVisible();
  await expect(page.locator('button[value=radius], [data-spot-preview] [data-spot-distance]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-spot-preview]')).toHaveCount(0);
  await expect(page.locator(`[data-spot-pin="${id}"]:not([inert] *)`)).toBeFocused();
  await expect(page).toHaveURL(/\/map\?cat=dinner$/);
});

test('nearby radius and area replace each other while keeping other filters', async ({ page, context, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context.setGeolocation({ latitude: 52.5282, longitude: 13.4024 });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?cat=dinner&bezirk=mitte');
  const radius = page.locator('button[value=radius]');
  const grid = page.locator('[data-filter-grid=radius]');
  const option = (meters: number) => grid.locator('[data-option="' + meters + '"]');
  const count = page.locator('[data-search-count]');
  await expect(page.locator('[data-pin-pane] [data-spot-pin]').first()).toBeVisible();
  await radius.click();
  const counts = [];
  for (const limit of [500, 1000, 2000]) {
    counts.push(Number(await option(limit).locator('[data-option-count]').textContent()));
  }
  expect(counts[0]).toBeGreaterThan(0);
  expect(counts).toEqual([...counts].sort((a, b) => a - b));
  await option(1000).click();
  await expect(radius).toHaveText('1 km');
  await expect(count).toHaveText(counts[1] + ' Treffer');
  const x = isMobile ? 40 : 140;
  await page.mouse.move(x, 215);
  await page.mouse.down();
  await page.mouse.move(x + (isMobile ? 210 : 520), 260, { steps: 23 });
  await page.mouse.up();
  const search = page.locator('[data-area-action=search]');
  await expect(search).toBeVisible();
  await expect(count).toHaveText(counts[1] + ' Treffer');
  expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await search.click();
  await expect(page.locator('[data-area-action=clear]')).toHaveText('Alle anzeigen');
  await expect(page.locator('[data-filter-chip-row] > button')).toHaveCount(0);
  await expect(radius).toHaveText('Nähe');
  await radius.click();
  await option(500).click();
  await expect(page.locator('[data-area-action=clear]')).toHaveCount(0);
  await expect(count).toHaveText(counts[0] + ' Treffer');
  await expect(page).toHaveURL(/\/map\?cat=dinner&bezirk=mitte$/);
  await page.reload();
  const visit = await page.evaluate(() => JSON.parse(sessionStorage.getItem('eat-this:map:1:/map')!));
  expect(visit).toMatchObject({ area: null, camera: null, query: 'cat=dinner&bezirk=mitte' });
  expect(visit.visible).toBeUndefined();
  await expect(page.locator('button[value=radius]')).toHaveText('Nähe');
});

test('preview actions show distance, link only the destination and request login for a guest heart', async ({ page, context }) => {
  await context.setGeolocation({ latitude: 52.5282, longitude: 13.4024 });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/en/map?cat=dinner&bezirk=mitte');
  await expect(page.locator('button[value=radius]')).toBeVisible();
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  const pin = page.locator('[data-pin-pane] [data-spot-pin]').first();
  await expect(pin).toBeVisible();
  await pin.press('Enter');
  const preview = page.locator('[data-spot-preview]');
  await expect(preview.locator('[data-spot-distance]')).toHaveText(/\d+\s*(km|m)/);
  await preview.getByRole('button', { name: 'Directions' }).click();
  const chooser = page.locator('[data-route-chooser]');
  await expect(chooser.getByRole('link', { name: 'Apple Maps' })).toBeVisible();
  const url = new URL((await chooser.getByRole('link', { name: 'Google Maps' }).getAttribute('href'))!);
  await chooser.getByRole('button', { name: 'Cancel' }).click();
  await expect(chooser).toHaveCount(0);
  expect([...url.searchParams.keys()]).toEqual(['api', 'destination']);
  expect(url.searchParams.get('destination')).toMatch(/^52\.\d+,13\.\d+$/);
  await preview.locator('[data-preview-heart]').click();
  await expect(page.locator('[data-login-panel]')).toBeVisible();
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
});

test('empty radius offers the first larger range with results and preserves category and district', async ({ page, context, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await context.setGeolocation({ latitude: 52.5399, longitude: 13.4024 });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?cat=dinner&bezirk=mitte');
  const radius = page.locator('button[value=radius]');
  await radius.click();
  const grid = page.locator('[data-filter-grid=radius]');
  const hits = Number(await grid.locator('[data-option="1000"] [data-option-count]').textContent());
  expect(hits).toBeGreaterThan(0);
  await grid.locator('[data-option="500"]').click();
  await expect(page.locator('[data-search-count]')).toHaveText('0 Treffer');
  await expect(page.locator('[data-recommendation=outside]').first()).toBeVisible();
  const expand = page.locator('[data-expand-radius="1000"]');
  await expect(expand).toHaveText('Auf 1 km erweitern · ' + hits + ' Treffer');
  await expect(expand).toBeInViewport();
  await expand.click();
  await expect(radius).toHaveText('1 km');
  await expect(page.locator('[data-search-count]')).toHaveText(hits + ' Treffer');
  await expect(page.locator('[data-recommendation], [data-expand-radius]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/map\?cat=dinner&bezirk=mitte$/);
});

test('preview paging follows the filtered list and keeps the selected logo clear of the card', async ({ page, context, isMobile, browserName }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context.setGeolocation({ latitude: 52.5282, longitude: 13.4024 });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?cat=dinner&bezirk=mitte');
  await expect(page.locator('button[value=radius]')).toBeVisible();
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  const rows = page.locator('[data-list-row]');
  const first = (await rows.first().getAttribute('data-list-row'))!;
  const second = (await rows.nth(1).getAttribute('data-list-row'))!;
  const pin = (id: string) => page.locator('[data-pin-pane] [data-spot-pin="' + id + '"]');
  const preview = page.locator('[data-spot-preview]');
  const change = async (direction: 1 | -1) => {
    if (!isMobile || browserName !== 'chromium') {
      await page.keyboard.press(direction === 1 ? 'ArrowRight' : 'ArrowLeft');
      return;
    }
    const box = (await preview.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    for (let i = 0; i <= 8; i++) {
      const x = box.x + box.width * (0.5 + direction * (4 - i) / 16);
      await cdp.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x, y: box.y + 32 }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
  await expect(pin(first)).toBeVisible();
  await pin(first).press('Enter');
  await expect(page.locator('[data-preview-open]')).toBeFocused();
  const initialBox = await preview.boundingBox();
  for (const [direction, id] of [[-1, first], [1, second], [-1, first], [1, second]] as const) {
    await change(direction);
    await expect(preview).toHaveAttribute('data-spot-preview', id);
    expect(await preview.boundingBox()).toEqual(initialBox);
    await expect(preview.locator('[data-preview-open]')).toHaveCSS('outline-style', 'none');
    const title = preview.locator('strong');
    await expect(preview).toHaveAccessibleName((await title.textContent())!);
    await expect(title).toHaveCSS('white-space', 'nowrap');
    await expect(title).toHaveCSS('text-overflow', 'ellipsis');
    await expect(preview.locator('[data-preview-open]')).toHaveAccessibleName((await title.textContent()) + ' öffnen');
    await expect(pin(id)).toHaveAttribute('data-list-preview', '');
    await expect(pin(id)).toHaveText('');
    await expect.poll(() => pin(id).locator('img').evaluate(img => {
      const icon = img.getBoundingClientRect();
      const card = document.querySelector('[data-spot-preview]')!.getBoundingClientRect();
      const panel = document.querySelector('[data-map-sheet]')!.getBoundingClientRect();
      const clear = (r: DOMRect) => icon.right <= r.left || icon.left >= r.right || icon.top >= r.bottom || icon.bottom <= r.top;
      return icon.left >= 0 && icon.right <= innerWidth && icon.top >= 0 && icon.bottom <= innerHeight && clear(card) && clear(panel);
    })).toBe(true);
    await expect(page.locator('[data-detail-root]')).toHaveCount(0);
  }
  await expect(rows.first()).toHaveAttribute('data-list-row', first);
  const position = (await pin(second).boundingBox())!;
  await page.locator('[data-preview-open]').click();
  await expect(page.locator('[data-detail-root=restaurant]')).toBeVisible();
  await expect(page).toHaveURL(/[?&]r=/);
  await page.goBack();
  await expect(preview).toHaveAttribute('data-spot-preview', second);
  await expect.poll(async () => {
    const restored = await pin(second).boundingBox();
    return restored ? Math.hypot(restored.x - position.x, restored.y - position.y) : Infinity;
  }).toBeLessThan(2);
});

test('list heart requests guest login without opening the spot', async ({ page }) => {
  await page.goto('/map?q=Gazzo');
  await expect(page.locator('[data-spot-pin]:not([inert] *)').first()).toBeVisible();
  await page.locator('[data-list-heart]').first().click();
  await expect(page.locator('[data-login-panel]')).toBeVisible();
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
});

test('a single match has a compact preview even with a tall portrait', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?q=Gazzo');
  const surface = isMobile ? '[data-pin-pane]' : '[data-overview-map]';
  const pin = page.locator(surface + ' [data-spot-pin]:not([inert] *)');
  await expect(pin).toHaveCount(1);
  await expect(pin).toBeVisible();
  await pin.press('Enter');
  const preview = page.locator('[data-spot-preview]');
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCSS('background-image', 'none');
  await expect(preview.locator('strong')).toHaveCSS('text-transform', 'none');
  await expect(preview.locator('strong')).toHaveText('Gazzo');
  const status = preview.locator('[data-preview-status]');
  await expect(status.locator('b')).toHaveText(/^(Geöffnet|Geschlossen)$/);
  const time = status.locator('[data-preview-time]');
  await expect(time).toHaveCSS('font-weight', '400');
  expect(await time.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await preview.locator('img').evaluate(async (img: HTMLImageElement) => {
    img.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="445"/>');
    await img.decode();
  });
  expect((await preview.boundingBox())!.height).toBe(106);
  // The street layer can replace the overview while the preview is open.
  const marker = page.locator('[data-live-map-layer] [data-spot-pin]:not([inert] *)').first();
  await expect(marker).toHaveText('');
  await preview.locator('[data-preview-close]').click();
  await expect(marker).toHaveAccessibleName('Gazzo');
  await expect(marker).toHaveText('');
});

test('a search draft leaves only the grip or tab, then restores the previous list and keyboard focus', async ({ page, isMobile }) => {
  await page.goto('/map?q=Pizza');
  const input = page.getByRole('searchbox');
  const form = page.getByRole('search');
  const sheet = page.locator('[data-map-sheet]');
  const choices = page.locator('[data-map-search-suggestions]');
  const list = page.locator('[data-sheet-content]');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await page.evaluate(phone => {
    if (phone) window.scrollTo({ top: 150, behavior: 'instant' });
    else document.querySelector('[data-sheet-content]')!.scrollTop = 150;
  }, isMobile);
  const position = () => list.evaluate((el, phone) => phone ? scrollY : el.scrollTop, isMobile);
  await expect.poll(position).toBe(150);
  if (isMobile) await input.tap();
  else await input.click();
  await input.fill('Gazz');
  await expect(choices).toBeVisible();
  await expect(form).toHaveCSS('outline-style', 'none');
  await expect(list).toBeHidden();
  await expect(page).toHaveURL(/map[?]q=Pizza$/);
  const grip = sheet.locator('[data-sheet-handle]');
  const tab = page.locator('[aria-controls="map-results-panel"]');
  if (isMobile) {
    await expect.poll(() => grip.evaluate(el => Math.round(innerHeight - el.getBoundingClientRect().bottom))).toBe(0);
    await grip.tap();
  } else {
    await expect(tab).toHaveAccessibleName('Ergebnisliste einblenden');
    await tab.click();
  }
  await expect(choices).toHaveCount(0);
  await expect(list).toBeVisible();
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
  await expect.poll(position).toBe(150);
  await input.focus();
  await input.press('ArrowDown');
  await expect(choices.getByRole('button').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(input).toBeFocused();
  await expect(form).toHaveCSS('outline-width', '2px');
  await expect(choices).toHaveCount(0);
  await expect.poll(position).toBe(150);
});

test('photo hearts have a fine outline and spots without photos show a short notice', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem('et-theme', 'dark'));
  await page.goto('/map?q=Barlevain');
  const row = page.locator('[data-list-row]').first();
  await expect(row).toContainText(/barlevain/i);
  const card = row.getByRole('button').first();
  await expect(card).toBeVisible();
  await expect(card.locator('[data-photo-notice]')).toHaveText('Bilder folgen.');
  await expect(row.locator('[data-list-heart]')).toBeVisible();
  await expect(card.locator('picture')).toHaveCount(0);
  const name = (await card.locator('h2').boundingBox())!;
  const heartBox = (await row.locator('[data-list-heart]').boundingBox())!;
  const notice = (await card.locator('[data-photo-notice]').boundingBox())!;
  expect(notice.width).toBeCloseTo((await card.boundingBox())!.width, 0);
  expect(notice.y + notice.height).toBeLessThan(name.y);
  const peek = (await card.locator('img').boundingBox())!;
  expect(heartBox.y + heartBox.height).toBeLessThan(peek.y);
  expect(peek.y + peek.height).toBeLessThan(name.y);
  await expect(row.locator('[data-spot-facts] [data-fact]')).toHaveCount(3);
  const input = page.getByRole('searchbox');
  await input.fill('Lovebirds');
  await input.press('Enter');
  const heart = row.locator('[data-list-heart]');
  await expect(row).toContainText(/lovebirds/i);
  await expect(row.locator('[data-photo-notice]')).toHaveCount(0);
  const photo = (await card.locator('picture img').first().boundingBox())!;
  expect(photo.width).toBeCloseTo(notice.width, 0);
  expect(photo.height).toBeCloseTo(notice.height, 0);
  await expect(heart).toHaveCSS('height', '44px');
  await expect(heart.locator('svg path')).toHaveCount(2);
  await expect(heart.locator('svg path').first()).toHaveCSS('stroke-width', '3.5px');
});

test('English photo notice stays in place through early search and detail loading', async ({ page }) => {
  const release = await holdScripts(page);
  try {
    await page.goto('/en/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
    await page.getByRole('search').locator('label').click();
    const input = page.locator('input[name="map-search"]');
    await input.fill('Barlevain');
    await input.press('Enter');
    const row = page.locator('[data-list-row]').first();
    await expect(row.locator('[data-photo-notice]')).toHaveText('Photos coming soon.');
    await row.getByRole('button').first().click();
    await expect(page.locator('[data-detail-root="preview"] [data-photo-notice]')).toHaveText('Photos coming soon.');
  } finally {
    release();
  }
  await expect(page.locator('[data-detail-root="restaurant"] [data-photo-notice]')).toHaveText('Photos coming soon.');
});

test('a spot without a photo keeps its distance, preview and details readable', async ({ page, context, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  await context.setGeolocation({ latitude: 52.5282, longitude: 13.4024 });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map?q=Imren');
  const row = page.locator('[data-list-slug="imren-grill-restaurant"]');
  await expect(row.locator('[data-photo-notice]')).toHaveText('Bilder folgen.');
  await expect(page.locator('[data-list-slug="imren-grill"] [data-photo-notice]')).toHaveText('Bilder folgen.');
  const distance = row.locator('[data-spot-distance]');
  await expect(distance).toHaveText(/\d+\s*(km|m)/);
  const status = (await row.locator('.et-label-open, .et-label-closed').boundingBox())!;
  const badge = (await distance.boundingBox())!;
  const heart = (await row.locator('[data-list-heart]').boundingBox())!;
  expect(status.y + status.height).toBeLessThan(badge.y);
  expect(badge.x + badge.width).toBeLessThan(heart.x);
  const id = await row.getAttribute('data-list-row');
  await page.locator(`[data-spot-pin="${id}"]:not([inert] *)`).first().press('Enter');
  const preview = page.locator('[data-spot-preview]');
  await expect(preview.locator('strong')).toHaveText('Imren Grill & Restaurant');
  await expect(preview.locator('[data-photo-notice]')).toHaveText('Bilder folgen.');
  await preview.locator('[data-preview-open]').click();
  const cover = page.locator('[data-detail-root="restaurant"] [data-spot-cover]');
  await expect(cover.locator('[data-spot-status]')).toBeVisible();
  await expect(cover.locator('[data-photo-notice]')).toHaveText('Bilder folgen.');
});

test('long branch names use the phone width and wrap within two lines', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await page.getByRole('search').locator('label').click();
  await page.getByRole('searchbox').fill('The Barn');
  const panel = page.locator('[data-map-search-suggestions]');
  await expect(panel).toBeVisible();
  if (isMobile) {
    const box = (await panel.boundingBox())!;
    expect(box.x).toBe(14);
    expect(box.width).toBe(292);
    expect(box.y + box.height).toBeLessThanOrEqual(568 - 80);
  }
  const name = panel.getByText('The Barn Café Checkpoint Charlie', { exact: true });
  await expect(name).toBeVisible();
  expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
    el.scrollHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 5)).toBe(true);
});

test('a short district selection frames individual pins and explains unexpected category matches', async ({ page }) => {
  await page.goto('/map?cat=pizza&bezirk=neukoelln');
  const pins = page.locator('[data-spot-pin]:visible');
  await expect(pins).toHaveCount(4);
  const framed = () => pins.evaluateAll(nodes => {
    const bounds = nodes.map(node => node.getBoundingClientRect());
    const sheet = document.querySelector('[data-map-sheet]')!.getBoundingClientRect();
    const right = sheet.left > innerWidth / 2 ? sheet.left : innerWidth;
    const bottom = right === innerWidth ? sheet.top : innerHeight;
    return bounds.length === 4 && bounds.every(r => r.left >= 0 && r.right <= right && r.top >= 50 && r.bottom <= bottom) &&
      Math.max(...bounds.map(r => r.y)) - Math.min(...bounds.map(r => r.y)) > 100;
  });
  await expect.poll(framed).toBe(true);
  const common = page.locator('[data-list-slug="common"]');
  await expect(common.locator('[data-category-tip]')).toContainText(/Pizza.*Hof/i);
  await expect(common.locator('[data-fact]')).toHaveCount(3);
  await page.getByRole('button', { name: 'Filter zurücksetzen: Kategorie', exact: true }).click();
  await expect(page.locator('[data-category-tip]')).toHaveCount(0);
  await expect.poll(() => pins.count()).toBeGreaterThan(4);
  await page.locator('[data-filter-chip-row] button[value=category]').click();
  await page.locator('[data-filter-grid=category] button[data-option=pizza]').click();
  await expect.poll(framed).toBe(true);
});

test('desktop list focus still highlights the matching logo after revisiting the search', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop rail');
  await page.goto('/map?q=The+Barn');
  const input = page.getByRole('searchbox');
  const rows = page.locator('[data-list-row]');
  const row = rows.nth(1);
  const id = await row.getAttribute('data-list-row');
  const pin = page.locator(`[data-spot-pin="${id}"]`);
  await expect(pin).toBeVisible();
  const width = (await pin.locator('img').boundingBox())!.width;
  await input.focus();
  await page.keyboard.press('Tab');
  await row.getByRole('button').first().focus();
  await expect(pin).toHaveAttribute('data-list-preview', '');
  await expect.poll(async () => (await pin.locator('img').boundingBox())!.width).toBeGreaterThan(width * 1.3);
  await rows.first().hover();
  await expect(pin).not.toHaveAttribute('data-list-preview', '');
  await expect(page.locator('[data-list-preview]')).toHaveCount(1);
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
});

test('food headline opens all matching spots before and after hydration', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  const release = await holdScripts(page);
  const input = page.getByRole('searchbox');
  const first = page.locator('[data-map-search-suggestions] button').first();
  const cards = page.locator('[data-list-row]');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
    await page.getByRole('search').locator('label').click();
    await input.fill('Zimtschnecke');
    await expect(first).toHaveAccessibleName(/Zimtschnecke Alle 5 Spots entdecken/i);
    await first.click();
    await expect(cards).toHaveCount(5);
    // Reproduce a late router replacement of the initial document URL.
    await page.evaluate(() => history.replaceState(history.state, '', location.pathname));
  } finally {
    release();
  }
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await expect(cards).toHaveCount(5);
  await expect(page.locator('[data-spot-pin]')).toHaveCount(5);
  await expect(page).toHaveURL(/[?&]q=Zimtschnecke/);
  await input.fill('Zimtschneck');
  await expect(first).toHaveAccessibleName(/Zimtschnecke Alle 5 Spots entdecken/i);
  await input.press('ArrowDown');
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(first).toHaveCount(0);
  await expect(cards).toHaveCount(5);
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
});

test('breakfast budget keeps all five pins and shows nearby status in the detail', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date('2026-12-31T09:45:00+01:00'));
  await page.goto('/map?cat=breakfast&bezirk=neukoelln&price=u10');
  const cards = page.locator('[data-list-slug]');
  await expect(cards).toHaveCount(5);
  await expect(page.locator('[data-spot-pin]')).toHaveCount(5);
  await expect(cards.last()).toHaveAttribute('data-list-slug', 'gorilla-baeckerei-neukoelln');
  await cards.last().getByRole('button').first().click();
  const related = page.locator('[data-related-spots]');
  await expect(related.locator('h3')).toHaveText('Auch in Neukölln');
  await expect(related.locator('a')).toHaveCount(3);
  const statuses = await related.locator('a').allTextContents();
  for (const text of statuses) expect(text).toMatch(/m · (Geöffnet|Geschlossen|Öffnungszeiten unbekannt)/);
  const closed = statuses.findIndex(text => !text.includes('Geöffnet'));
  if (closed >= 0) expect(statuses.slice(closed).join(' ')).not.toContain('Geöffnet');
});

test('a filtered link accepts a reset tap while the map controller is loading', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  const release = await holdScripts(page);
  const row = page.locator('[data-filter-chip-row]');
  const clear = row.getByRole('button', { name: 'Filter zurücksetzen: Geöffnet', exact: true });
  try {
    await page.goto('/map?cat=must-eats&bezirk=charlottenburg&price=10&open=1', { waitUntil: 'commit' });
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(
      entry => entry.name.includes('/map-input.js')
    ));
    await clear.scrollIntoViewIfNeeded();
    if (isMobile) await clear.tap();
    else await clear.click();
  } finally {
    release();
  }
  await expect(clear).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.has('open')).toBe(false);
  await expect(row.locator('[value=bezirk]')).toHaveText('Charlottenburg');
  await expect(row.locator('[value=price]')).toHaveText('10–20 €');
});

test('budget ranking is stable across the controller handover', async ({ page }) => {
  const release = await holdScripts(page);
  const rows = page.locator('[data-list-row]');
  const names = () => rows.getByRole('heading').allTextContents();
  let firstNames: string[];
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-plane]')).toHaveAttribute('data-input-ready', '');
    for (const [chip, option] of [['category', 'breakfast'], ['bezirk', 'Neukölln'], ['price', 'u10']]) {
      await page.locator(`[data-filter-chip-row] button[value="${chip}"]`).click();
      await page.locator(`[data-filter-grid="${chip}"] button[data-option="${option}"]`).click();
    }
    await expect(rows).toHaveCount(5);
    await expect(rows.last()).toContainText(/Gorilla/i);
    firstNames = await names();
  } finally {
    release();
  }
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await expect(page.locator('[data-filter-chip-row] button[value=price]')).toHaveText('<10 €');
  await expect.poll(names).toEqual(firstNames);
});

test('Ramen keeps the suggested order, distinct pins, local preview and dish recommendations', async ({ page }) => {
  await page.goto('/map');
  await page.getByRole('search').locator('label').click();
  const input = page.getByRole('searchbox');
  await input.fill('Ramen');
  const menu = page.locator('[data-map-search-suggestions]');
  const headline = menu.locator('[data-discover]');
  await expect(headline.locator('span').first()).toHaveText('Ramen');
  const names = await menu.locator('button:not([data-discover]) > span:first-child').allTextContents();
  expect(names.length).toBeGreaterThan(2);
  await headline.click();
  await expect(input).toHaveValue('Ramen');
  const titles = page.locator('[data-list-row] h2');
  await expect(titles).toHaveCount(names.length);
  const rows = await titles.allTextContents();
  for (const [index, name] of names.entries()) expect(rows[index]).toContain(name);
  await expect(page.locator('[data-spot-pin]')).toHaveCount(names.length);
  const pin = page.locator('[data-spot-pin][aria-label="Fukagawa Ramen XBerg"]');
  await pin.press('Enter');
  await expect(pin).toHaveAttribute('data-list-preview', '');
  await expect(page.locator('[data-preview-location]')).toHaveText('Moritzplatz · Kreuzberg');
  await page.locator('[data-preview-open]').click();
  const related = page.locator('[data-related-spots]');
  await expect(related.locator('h3')).toHaveText('Mehr Ramen');
  await expect(related.locator('strong')).toHaveCount(3);
  for (const name of await related.locator('strong').allTextContents()) expect(name).toMatch(/Ramen/i);
});

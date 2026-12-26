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
    } finally {
      release();
    }
    // The opening suggestions are already usable. This test exercises the
    // React list after it has taken over the focused field and its draft.
    await expect(page.locator('.leaflet-container')).toBeVisible();
    const result = page.locator('[data-map-search-suggestions]').getByText('Gazzo', { exact: true });
    await expect(result).toBeVisible();
    await expect(field).toHaveValue('Gazzo');
    await expect(field).toBeFocused();
    await result.tap();
    await expect(page.locator('[data-detail-root="restaurant"]')).toContainText('Gazzo');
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
          await expect(page).toHaveURL(/\?q=Gazzo$/);
          await cards.getByRole('button').first().click();
        }
        await expect(page.locator('[data-detail-root="preview"] h2')).toHaveText('Gazzo');
      }
    } finally {
      release();
    }
    if (flow === 'term') {
      await expect(page.locator('.leaflet-container')).toBeVisible();
      await expect(field).toHaveValue(/^pizza$/i);
      await expect.poll(firstIds).toEqual(selected);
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
    const choice = page.locator('[data-filter-grid="bezirk"] button[data-option]:not([data-option=""]):enabled').last();
    const area = await choice.getAttribute('data-option');
    await choice.click();
    await expect(rows.first()).toContainText(area!);
    await page.getByRole('search').locator('label').click();
    await field.fill('xyzxyzzxyz');
    await field.press('Enter');
    const empty = page.locator('[data-first-results] [role="status"]');
    await expect(empty).toContainText('xyzxyzzxyz');
    await empty.getByRole('button').click();
    await expect(field).toHaveValue('xyzxyzzxyz');
    await empty.getByRole('button').click();
    await expect(field).toHaveValue('');
    await expect(rows.first()).toBeVisible();
    const first = await rows.first().locator('h2').innerText();
    await rows.first().getByRole('button').first().click();
    const preview = page.locator('[data-detail-root="preview"]');
    await expect(preview.locator('h2')).toHaveText(first);
    await preview.getByRole('button').click();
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
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(suggestions).toHaveCount(0);
  await expect(field).toHaveValue('Gazzo');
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
        const rect = pin.getBoundingClientRect();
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
    await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(point.name);
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  } finally {
    release.resolve();
  }
});

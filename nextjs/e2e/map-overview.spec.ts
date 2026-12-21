import { expect, test } from './test';

test('keeps the preview anchored when browser bars reserve a taller canvas', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Only the phone reserves the full screen height.');
  await page.setViewportSize({ width: 360, height: 916 });
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  const previews: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/basemap/overview/light/opening')) previews.push(path);
  });
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    const image = page.locator('[data-opening-plane] picture img');
    await expect(image).toBeVisible();
    await expect(page.locator('[data-opening-pin] img').first()).toHaveCSS('filter', /invert\(1\)/);
    await expect(page.locator('[data-opening-pin] img').first()).toHaveCSS('clip-path', 'none');
    // Both the full screen and the visible viewport must select the same crop.
    await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).currentSrc)).toContain('opening-compact.webp');
    await page.setViewportSize({ width: 360, height: 740 });
    // Model useMapViewportVars reserving the screen height before Leaflet starts.
    const delta = await image.evaluate(el => {
      const top = el.getBoundingClientRect().top;
      document.documentElement.style.setProperty('--map-canvas-height', '916px');
      return el.getBoundingClientRect().top - top;
    });
    await expect(page.locator('[data-map-canvas]')).toHaveCSS('height', '916px');
    expect(Math.abs(delta)).toBeLessThan(1);
    expect(previews).toEqual(['/basemap/overview/light/opening-compact.webp']);
  } finally {
    held.resolve();
  }
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
});

test('shows the sharp dark centre while Leaflet is still loading', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Only the compact phone view shows the sharp centre before Leaflet.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('et-theme', 'dark'));
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/map-overview*.js*', async route => {
    await held.promise;
    await route.continue();
  });
  const centre = /\/basemap\/overview\/dark\/2200-1343\.webp\?/;
  const requests: string[] = [];
  page.on('request', request => {
    if (centre.test(request.url())) requests.push(request.url());
  });
  try {
    await page.goto('/map', { waitUntil: 'domcontentloaded' });
    const picture = page.locator('[data-opening-plane] picture');
    const layer = await picture.evaluate(node => {
      const style = getComputedStyle(node, '::after');
      return { image: style.backgroundImage, size: style.width, events: style.pointerEvents };
    });
    expect(layer.image).toMatch(centre);
    expect(layer.size).toBe('512px');
    expect(layer.events).toBe('none');
    await expect.poll(() => requests.length).toBe(1);
    await expect(page.locator('[data-opening-pin] img').first()).toHaveCSS('filter', 'none');
    await expect(page.locator('[data-opening-pin]').first()).toBeVisible();
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  } finally {
    held.resolve();
  }
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  await expect(page.locator('.leaflet-tile-loaded[src*="/dark/2200-1343."]')).toHaveCount(1);
  expect(requests).toHaveLength(1);
});

test('loads the paper below the first photo on early scroll without waiting for hydration', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Only compact phones defer offscreen paper.');
  await page.setViewportSize({ width: 390, height: 844 });
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  const paper = /hero-paper-480\.webp/;
  const first = page.locator('[data-list-row] button').first();
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(first).toBeVisible();
    await expect(page.locator('[data-opening-pin]').first()).toBeVisible();
    test.skip(await first.getAttribute('data-paper') !== null, 'A text-only row needs the paper immediately.');
    expect(await first.locator('h2').evaluate(title => title.getBoundingClientRect().top)).toBeGreaterThan(844);
    expect(await first.evaluate(el => getComputedStyle(el).backgroundImage)).toBe('none');
    // A lower row without a photo also has a label, below the fold.
    const label = page.locator('[data-list-row] + [data-list-row] .et-label-must-eat').first();
    await label.evaluate(el => el.closest('button')!.setAttribute('data-paper', ''));
    await expect(label).not.toHaveCSS('font-family', /neue-haas/);
    const loaded = page.waitForResponse(paper);
    await page.evaluate(() => window.scrollBy(0, 200));
    await expect(first).toHaveCSS('background-image', paper);
    await expect(label).toHaveCSS('font-family', /neue-haas/);
    expect((await loaded).ok()).toBe(true);
  } finally {
    held.resolve();
  }
});

for (const stalled of [false, true]) {
  const scenario = stalled ? 'the centre stalls' : 'the centre loads';
  test(`loads compact map edges when ${scenario}`, async ({ isMobile, page }) => {
    test.skip(!isMobile, 'Only the compact phone view prioritizes one tile.');
    await page.setViewportSize({ width: 390, height: 844 });
    const centre = /\/basemap\/overview\/light\/2200-1343\.webp\?/;
    const edges = page.locator('.leaflet-tile-loaded:is([src*="2200-1342."], [src*="2200-1344."])');
    const held = Promise.withResolvers<void>();
    await page.route(centre, async route => {
      await held.promise;
      await route.continue();
    });

    // Keep the 750 ms fallback independent of network and CI speed.
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now + 1000);
    const requested = page.waitForRequest(centre);
    try {
      await page.goto('/map', { waitUntil: 'domcontentloaded' });
      await requested;
      await expect(page.locator('[data-overview-map] [data-spot-pin]').first()).toBeVisible();
      await expect(page.locator('[data-opening-map]')).toBeVisible();
      await expect(page.locator('.leaflet-tile')).toHaveCount(0);
      if (stalled) {
        await page.clock.fastForward(750);
        await expect(edges).toHaveCount(2);
      }
    } finally {
      held.resolve();
    }
    await expect(edges).toHaveCount(2);
    await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  });
}

test('shows local Berlin tiles and switches from a draggable 2D overview to vector streets on zoom', async ({ page }) => {
  const overview: string[] = [];
  const vectors: string[] = [];
  page.on('response', response => {
    if (!response.ok()) return;
    if (/\/basemap\/overview\/light\/opening(?:-phone|-compact)?\.webp$/.test(new URL(response.url()).pathname)) overview.push(response.url());
  });
  page.on('request', request => {
    if (request.url() === 'https://tiles.openfreemap.org/planet') vectors.push(request.url());
  });
  await page.goto('/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await expect.poll(() => overview.length).toBeGreaterThan(0);
  expect(vectors).toHaveLength(0);
  await expect(page.locator('.maplibregl-canvas')).toHaveCount(0);
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  await page.locator('[data-overview-map]').focus();
  await page.keyboard.press('ArrowRight');
  expect(vectors).toHaveLength(0);
  await page.keyboard.press('Equal');
  await expect.poll(() => vectors.length).toBeGreaterThan(0);
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
});

test('keeps the original spot artwork, photo list and search in both palettes', async ({ page, isMobile }) => {
  await page.goto('/map');
  const map = page.locator('[data-overview-map]');
  const namedPin = map.locator('[data-spot-pin]').first();
  await expect(namedPin).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
    await expect(namedPin.locator('img')).toHaveAttribute('src', /spot-marker\.webp/);
    await expect(namedPin.locator('img')).toHaveCSS('filter', theme === 'light' ? /invert\(1\)/ : 'none');
    await expect(namedPin.locator('img')).toHaveCSS('clip-path', 'none');
    await expect(namedPin.locator('[data-spot-name]')).toHaveText((await namedPin.getAttribute('aria-label'))!);
    const placement = await namedPin.evaluate(pin => {
      const label = getComputedStyle(pin.querySelector('[data-spot-name]')!);
      return { below: parseFloat(label.top) > pin.clientHeight, left: parseFloat(label.left), center: pin.clientWidth / 2, translate: label.translate };
    });
    expect(placement.below).toBe(true);
    expect(placement.left).toBeCloseTo(placement.center);
    expect(placement.translate).toMatch(/^-50%/);
    await expect(page.locator('[data-list-row]').first().getByRole('heading', { level: 2 })).toBeVisible();
    await expect(page.locator('[data-map-burger]')).toHaveText('Menü');
  }
  const toolbar = page.getByRole('search');
  if (isMobile) {
    await expect(toolbar).toHaveAttribute('data-collapsed', '');
    await toolbar.locator('label').click();
  }
  await toolbar.getByRole('searchbox').fill('Brammibals');
  await page.locator('[data-map-search-suggestions] button').first().click();
  await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(/Brammibal/);
  const selected = page.locator('.maplibregl-marker [aria-pressed="true"]');
  await expect(selected.locator('img')).toHaveAttribute('src', /spot-marker\.webp/);
  await expect(selected.locator('img')).toHaveCSS('filter', 'none');
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  await expect(selected.locator('img')).toHaveCSS('filter', /invert\(1\)/);
  await expect(selected.locator('img')).toHaveCSS('clip-path', 'none');
});

test('the protruding Must Eat card is part of the spot target', async ({ page }) => {
  await page.goto('/map?r=oka-onigiri');
  const pin = page.locator('.maplibregl-marker [aria-pressed=true][aria-label="OKA Onigiri"]');
  await expect(pin).toBeInViewport();
  // The card extends past the button's top right corner.
  await expect.poll(() => pin.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.right + 4, rect.top + 4);
    return hit?.closest('[data-spot-pin]') === el;
  })).toBe(true);
});

test('keeps the selected pizza name in its compact red label', async ({ page }) => {
  await page.goto('/map?r=standard-serious-pizza-mitte');
  const label = page.locator('.maplibregl-marker [aria-pressed=true] [data-spot-name]');
  await expect(label).toBeVisible();
  await expect(label).toHaveText('Standard Serious Pizza Mitte');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const size = await label.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return { lines: range.getClientRects().length, width: el.getBoundingClientRect().width };
  });
  expect(size.lines).toBe(2);
  expect(size.width).toBeLessThan(120);
  await expect(label).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('reveals names on pin intent and opens the matching spot in either renderer', async ({ page, isMobile }) => {
  for (const [url, surface] of [['/map', '[data-overview-map]'], ['/map?r=volk', '.maplibregl-map']]) {
    await page.goto(url);
    const pins = page.locator(surface + ' [data-spot-pin][aria-pressed=false]');
    await expect(pins.first()).toBeVisible();
    if (surface === '.maplibregl-map' && isMobile) {
      await page.locator('.maplibregl-marker [aria-pressed=true] [data-spot-name]').tap();
      await expect(page.locator('[data-map-body]')).toHaveAttribute('data-map-snap', 'peek');
    }
    await expect(pins.locator('[data-spot-name]:visible')).toHaveCount(0);
    const id = await pins.evaluateAll(items => items.find(pin => {
      const box = pin.getBoundingClientRect();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      return x > 40 && x < innerWidth - 80 && y > 80 && y < innerHeight - 80 &&
        pin.contains(document.elementFromPoint(x, y)) &&
        new Set(document.elementsFromPoint(x, y).map(el => el.closest('[data-spot-pin]')).filter(Boolean)).size === 1;
    })?.getAttribute('data-spot-pin'));
    expect(id).toBeTruthy();
    // The detail camera settles over VOLK while neighbouring markers enter.
    // Use a distinct nearby pin for the desktop hover after that movement.
    const pin = !isMobile && surface === '.maplibregl-map'
      ? pins.filter({ hasText: 'Standard Serious Pizza Mitte' })
      : page.locator(surface + ' [data-spot-pin="' + id + '"]');
    const name = await pin.getAttribute('aria-label');
    if (isMobile) {
      await pin.tap();
    } else {
      await pin.hover();
      const label = pin.locator('[data-spot-name]');
      await expect(label).toBeVisible();
      await expect(label).toHaveText(name!);
      await expect(label).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await page.mouse.move(0, 0);
      await expect(label).toBeHidden();
      await page.keyboard.press('Tab');
      await pin.focus();
      await expect(label).toBeVisible();
      await page.keyboard.press('Enter');
    }
    await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(name!, { ignoreCase: true });
    await expect(page.locator('.maplibregl-marker [aria-pressed=true] [data-spot-name]')).toBeVisible();
  }
});

test('keeps focus and suggests a spot typed before the map controller loads', async ({ page }) => {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await promise;
    await route.continue();
  });
  const input = page.getByRole('searchbox');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await page.getByRole('search').locator('label').click();
    await input.fill('Brammibals');
  } finally {
    resolve();
  }
  await expect(page.locator('[data-map-search-suggestions] button').first()).toContainText('Brammibal');
  await expect(input).toHaveValue('Brammibals');
  await expect(input).toBeFocused();
});

test('applies one filter tap made while the map controller is downloading', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/chunks/**', async route => {
    await held;
    await route.continue();
  });
  const toggle = page.locator('[data-filter-chip-row] button[aria-pressed]');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await toggle.click();
  } finally {
    release();
  }
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('completes a street, a district and a dish and applies each choice to the spot list', async ({ page, isMobile }) => {
  await page.goto('/map');
  const search = page.getByRole('search');
  const input = search.getByRole('searchbox');
  for (const [prefix, label] of [['Torstr', /^Torstr(?:aße|\.)$/i], ['Kreuzb', /^Kreuzberg$/], ['piz', /^pizza$/i]] as const) {
    if (isMobile && !await input.isVisible()) await search.locator('label').click();
    await input.fill(prefix);
    const choice = page.locator('[data-map-search-suggestions] button').filter({
      has: page.locator('span:first-child').filter({ hasText: label }),
    }).first();
    await expect(choice).toBeVisible();
    const value = await choice.locator('span').first().innerText();
    await choice.click();
    await expect(input).toHaveValue(value);
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(value);
    await expect(page.locator('[data-map-search-suggestions]')).toHaveCount(0);
    await expect(page.locator('[data-list-row]').first()).toBeVisible();
    await expect(page.locator('[data-detail-root="restaurant"]')).toHaveCount(0);
  }
});

test('shows source links before hydration and collapses them on keyboard zoom', async ({ page }) => {
  let resume!: () => void;
  const held = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/_next/static/chunks/**', async route => { await held; await route.continue(); });
  const credit = page.locator('[data-map-credit-dock] details');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(credit.getByRole('link', { name: '© OpenMapTiles' })).toBeVisible();
    await expect(credit.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
  } finally { resume(); }
  const map = page.locator('[data-overview-map]');
  await map.focus();
  await expect(credit.locator('a:visible')).toHaveCount(2);
  await page.keyboard.press('Equal');
  await expect(credit.locator('a:visible')).toHaveCount(0, { timeout: 2500 });
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(credit.locator('a:visible')).toHaveCount(0);
});

test('collapses initial detail credits after five seconds and lets the visitor reopen them', async ({ page, isMobile }) => {
  await page.goto('/map?r=standard-serious-pizza-mitte', { waitUntil: 'commit' });
  const credit = page.locator('[data-map-credit-dock] details');
  await expect(credit.locator('a:visible')).toHaveCount(2);
  const started = Date.now();
  await expect(credit.locator('a:visible')).toHaveCount(0, { timeout: 15000 });
  expect(Date.now() - started).toBeGreaterThan(4500);
  const toggle = credit.locator('summary');
  await expect(toggle).toHaveAccessibleName('Kartenquellen');
  await expect(toggle).toHaveCSS('width', '24px');
  await expect(toggle.locator('span')).toHaveCSS('width', '12px');
  if (isMobile) await toggle.tap();
  else await toggle.press('Enter');
  await expect(credit.getByRole('link', { name: '© OpenStreetMap' })).toBeVisible();
  await expect(credit.getByRole('link', { name: '© OpenMapTiles' })).toHaveAttribute('href', 'https://openmaptiles.org/');
});

test('collapses the detail credit on the first mouse wheel input', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Mouse wheel input');
  await page.goto('/map?r=victoria-bar', { waitUntil: 'commit' });
  const canvas = page.locator('.maplibregl-canvas');
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toBeVisible();
  await canvas.hover({ position: { x: 180, y: 160 } });
  const links = page.locator('[data-map-credit-dock] a:visible');
  await expect(links).toHaveCount(2);
  await page.mouse.wheel(0, -150);
  await expect(links).toHaveCount(0, { timeout: 1500 });
});

test('a touch on overlapping Mitte pins zooms the group before picking the pizza spot', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch input');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  await page.goto('/map');
  const name = 'Standard Serious Pizza Mitte';
  const pin = page.locator('[data-spot-pin]').and(page.getByRole('button', { name, exact: true }));
  await expect(pin).toBeVisible();
  const tap = await pin.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    const stack = document.elementsFromPoint(x, y).map(hit => hit.closest('[data-spot-pin]')?.getAttribute('aria-label'));
    return { x, y, names: [...new Set(stack.filter(Boolean))] };
  });
  expect(tap.names).toContain(name);
  expect(tap.names.length).toBeGreaterThan(1);
  await page.touchscreen.tap(tap.x, tap.y);
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
  await pin.tap();
  await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(name);
});

test('opening a spot requests vector streets at the destination zoom', async ({ page }) => {
  const zooms: number[] = [];
  await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
    json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'], maxzoom: 14 },
  }));
  await page.route('https://tiles.openfreemap.org/planet/test/**', route => {
    zooms.push(Number(new URL(route.request().url()).pathname.split('/')[3]));
    return route.fulfill({ status: 204 });
  });
  await page.goto('/map?r=stoke', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toBeVisible();
  await expect.poll(() => zooms.length).toBeGreaterThan(0);
  expect(zooms[0]).toBe(14);
});

test.describe('phone spot map', () => {
  test.use({ viewport: { width: 360, height: 780 }, screen: { width: 360, height: 780 } });

  test('loads streets under the sheet only when the grip uncovers them', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'The desktop panel sits beside the map.');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const tiles = new Set<string>();
    await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
      json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'], maxzoom: 14 },
    }));
    await page.route('https://tiles.openfreemap.org/planet/test/**', route => {
      tiles.add(route.request().url());
      return route.fulfill({ status: 204 });
    });
    await page.goto('/map?r=stoke', { waitUntil: 'domcontentloaded' });
    const pin = page.locator('.maplibregl-marker [aria-pressed=true]');
    const canvas = page.locator('.maplibregl-canvas');
    const height = () => canvas.evaluate(el => el.getBoundingClientRect().height);
    const tip = () => pin.evaluate(el => el.getBoundingClientRect().bottom);
    await expect(pin).toBeVisible();
    await expect.poll(() => tiles.size).toBeGreaterThanOrEqual(4);
    expect(await height()).toBeLessThan(420);
    expect(tiles.size).toBe(4);
    const y = await tip();
    const handle = page.locator('[data-sheet-handle]');
    const drag = async (delta: number) => {
      const box = (await handle.boundingBox())!;
      const mid = box.y + box.height / 2;
      await page.mouse.move(180, mid);
      await page.mouse.down();
      await page.mouse.move(180, mid + delta, { steps: 10 });
      await page.mouse.up();
    };
    // The resting edge follows the gallery height. Drag to the same viewport position.
    const travel = 690 - (await handle.boundingBox())!.y;
    await drag(travel);
    await expect.poll(() => handle.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan(650);
    await expect.poll(height).toBeGreaterThanOrEqual(780);
    await expect.poll(() => tiles.size).toBe(6);
    await expect.poll(async () => Math.abs(await tip() - y)).toBeLessThan(2);
    await drag(-travel);
    await expect.poll(height).toBeLessThan(420);
    await expect.poll(async () => Math.abs(await tip() - y)).toBeLessThan(2);
  });
});

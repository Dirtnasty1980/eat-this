import { enableDataSaver, expect, requestPhoneOverview, test, type Page } from './test';

test('keeps the opening tiles anchored when browser bars reserve a taller canvas', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Only the phone reserves the full screen height.');
  await page.setViewportSize({ width: 360, height: 916 });
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    const image = page.locator('[data-phone-artwork]');
    await expect(image).toBeVisible();
    await expect(image).toHaveCSS('width', '512px');
    await expect(page.locator('[data-opening-pin] img').first()).toHaveCSS('filter', /invert\(1\)/);
    await expect(page.locator('[data-opening-pin] img').first()).toHaveCSS('clip-path', 'none');
    await page.setViewportSize({ width: 360, height: 740 });
    // Model useMapViewportVars reserving the screen height before Leaflet starts.
    const delta = await image.evaluate(el => {
      const top = el.getBoundingClientRect().top;
      document.documentElement.style.setProperty('--map-canvas-height', '916px');
      return el.getBoundingClientRect().top - top;
    });
    await expect(page.locator('[data-map-canvas]')).toHaveCSS('height', '916px');
    expect(Math.abs(delta)).toBeLessThan(1);
    await expect(image).toHaveCSS('width', '512px');
  } finally {
    held.resolve();
  }
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
});

test('shows the sharp dark centre while Leaflet is still loading', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Check the narrow phone layout.');
  await page.addInitScript(enableDataSaver);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('et-theme', 'dark'));
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/map-overview*.js*', async route => {
    await held.promise;
    await route.continue();
  });
  const centre = /\/basemap\/overview\/dark\/phone-vector\.svg\.gz\?/;
  const requests: string[] = [];
  page.on('request', request => {
    if (centre.test(request.url())) requests.push(request.url());
  });
  try {
    await page.goto('/map', { waitUntil: 'domcontentloaded' });
    const picture = page.locator('[data-phone-artwork]');
    const layer = await picture.evaluate(node => {
      const style = getComputedStyle(node);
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
  await expect(page.locator('.leaflet-image-layer[src*="/dark/phone-"]')).toHaveCount(1);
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
    expect(await first.locator('h2').evaluate(title => title.getBoundingClientRect().top)).toBeGreaterThan(844);
    expect(await first.evaluate(el => getComputedStyle(el).backgroundImage)).toBe('none');
    const loaded = page.waitForResponse(paper);
    await page.evaluate(() => window.scrollBy(0, 200));
    await expect(first).toHaveCSS('background-image', paper);
    expect((await loaded).ok()).toBe(true);
  } finally {
    held.resolve();
  }
});

for (const mode of ['vector', '2D'] as const) {
  test(`a slow centre tile never delays the sharp edges (${mode})`, async ({ isMobile, page }) => {
    test.skip(!isMobile, 'Check the wide phone layout.');
    if (mode === '2D') await page.addInitScript(enableDataSaver);
    await page.setViewportSize({ width: 480, height: 844 });
    const held = Promise.withResolvers<void>();
    let centreRequested = false;
    await page.route('**/4400-2687.webp*', async route => {
      centreRequested = true;
      await held.promise;
      await route.continue();
    });
    const edges = new Set<string>();
    page.on('response', response => {
      const file = new URL(response.url()).pathname.split('/').pop();
      if (response.ok() && (file === '4400-2686.webp' || file === '4400-2688.webp')) edges.add(file);
    });
    try {
      await page.goto('/map', { waitUntil: 'domcontentloaded' });
      await expect.poll(() => centreRequested).toBe(true);
      await expect.poll(() => edges.size).toBe(2);
      if (mode === '2D') {
        await expect(page.locator('.leaflet-tile-loaded:is([src*="4400-2686."], [src*="4400-2688."])')).toHaveCount(2);
        await expect(page.locator('[data-opening-map]')).toBeVisible();
      } else {
        await expect(page.locator('.maplibregl-canvas')).toBeVisible();
        await expect(page.locator('[data-overview-map]')).toHaveCount(0);
      }
    } finally {
      held.resolve();
    }
    await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  });
}

test('a missing phone view falls back to native street tiles', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Check the narrow phone layout.');
  await page.addInitScript(enableDataSaver);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/phone-vector.svg.gz*', route => route.abort());
  await page.goto('/map');
  await expect(page.locator('.leaflet-tile-loaded[src*="4400-2687."]')).toBeVisible();
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
});

test('shows local Berlin tiles and switches from a draggable 2D overview to vector streets on zoom', async ({ page, isMobile }) => {
  const vectors: string[] = [];
  page.on('request', request => {
    if (request.url() === 'https://tiles.openfreemap.org/planet') vectors.push(request.url());
  });
  // Exercise an early zoom even when the phone prepares WebGL before page load.
  const streets = Promise.withResolvers<void>();
  if (isMobile) await page.route('**/basemap/style*.json*', async route => {
    await streets.promise;
    await route.continue();
  });
  await page.goto('/map', { waitUntil: 'domcontentloaded' });
  if (isMobile) await requestPhoneOverview(page);
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  // Phones may already be preparing streets behind the overview.
  if (!isMobile) expect(vectors).toHaveLength(0);
  await expect(page.locator('.maplibregl-canvas')).toBeHidden();
  await expect(page.locator('.leaflet-tile-loaded, .leaflet-image-layer[src*="phone-"]').first()).toBeVisible();
  if (!isMobile) await expect(page.locator('.leaflet-tile-loaded').first()).toHaveCSS('mix-blend-mode', 'normal');
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  await page.locator('[data-overview-map]').focus();
  await page.keyboard.press('ArrowRight');
  if (!isMobile) expect(vectors).toHaveLength(0);
  await expect(page.locator('.maplibregl-canvas')).toBeHidden();
  await page.keyboard.press('Equal');
  streets.resolve();
  await expect.poll(() => vectors.length).toBeGreaterThan(0);
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
});

test('keeps the original spot artwork, photo list and search in both palettes', async ({ page, isMobile }) => {
  await page.goto('/map');
  const map = page.locator(isMobile ? '.maplibregl-map' : '[data-overview-map]');
  if (isMobile) {
    await expect(map).toBeVisible();
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  }
  const namedPin = map.locator('[data-spot-pin]').first();
  await expect(namedPin).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
    await expect(namedPin.locator('img')).toHaveAttribute('src', /spot-marker\.webp/);
    await expect(namedPin.locator('img')).toHaveCSS('filter', theme === 'light' ? /invert\(1\)/ : 'none');
    await expect(namedPin.locator('img')).toHaveCSS('clip-path', 'none');
    await expect(namedPin).toHaveAccessibleName(/.+/);
    await namedPin.focus();
    await expect(namedPin).toHaveText('');
    await namedPin.blur();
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

test('the selected pin keeps its accessible name without duplicating the detail heading', async ({ page }) => {
  await page.goto('/map?r=standard-serious-pizza-mitte');
  const pin = page.locator('.maplibregl-marker [aria-pressed=true]');
  await expect(pin).toHaveAccessibleName('Standard Serious Pizza Mitte');
  await expect(pin).toHaveText('');
});

test('keeps pins unlabelled visually and opens the matching spot in either renderer', async ({ page, isMobile }) => {
  // Keep the overview available for its own tap. A separate test holds
  // a finger across the handover, and the second pass taps the GL map.
  const streets = Promise.withResolvers<void>();
  if (isMobile) await page.route('**/basemap/style*.json*', async route => {
    await streets.promise;
    await route.continue();
  });
  for (const [url, surface] of [['/map', '[data-overview-map]'], ['/map?r=volk', '.maplibregl-map']]) {
    await page.goto(url);
    if (isMobile && url === '/map') await requestPhoneOverview(page);
    const pins = page.locator(surface + ' [data-spot-pin][aria-pressed=false]');
    await expect(pins.first()).toBeVisible();
    if (surface === '.maplibregl-map' && isMobile) {
      await page.locator('.maplibregl-marker [aria-pressed=true]').tap();
      await expect(page.locator('[data-map-body]')).toHaveAttribute('data-map-snap', 'peek');
    }
    await expect(pins.first()).toHaveText('');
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
      ? pins.and(page.getByRole('button', { name: 'Standard Serious Pizza Mitte', exact: true }))
      : page.locator(surface + ' [data-spot-pin="' + id + '"]');
    const name = await pin.getAttribute('aria-label');
    if (isMobile) {
      try {
        await pin.tap();
      } finally {
        streets.resolve();
      }
    } else {
      await pin.hover();
      await expect(pin).toHaveText('');
      await page.mouse.move(0, 0);
      await page.keyboard.press('Tab');
      await pin.focus();
      await expect(pin).toHaveAccessibleName(name!);
      await expect(pin).toHaveText('');
      await page.keyboard.press('Enter');
    }
    if (url === '/map') {
      await expect(page.locator('[data-spot-preview] strong')).toHaveText(name!);
      await expect(page.locator('[data-detail-root]')).toHaveCount(0);
      if (isMobile) await page.locator('[data-preview-open]').tap();
      else await page.locator('[data-preview-open]').press('Enter');
    }
    await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(name!, { ignoreCase: true });
    await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toHaveAccessibleName(name!);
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
  const toggle = page.locator('[data-filter-chip-row] button[value=open]');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await toggle.click();
  } finally {
    release();
  }
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.locator('[data-filter-grid=open]').getByText('Jetzt geöffnet').click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => new URL(page.url()).searchParams.get('open')).toBe('1');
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
    const value = (await choice.locator('span').first().textContent())!;
    await choice.click();
    await expect(input).toHaveValue(value);
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(value);
    await expect(page.locator('[data-map-search-suggestions]')).toHaveCount(0);
    await expect(page.locator('[data-list-row]').first()).toBeVisible();
    await expect(page.locator('[data-detail-root="restaurant"]')).toHaveCount(0);
  }
});

test('shows source links before hydration and collapses them on keyboard zoom', async ({ page }) => {
  // Start on the 2D map so keyboard zoom triggers the handover.
  await page.addInitScript(enableDataSaver);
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
  const links = page.locator('[data-map-credit-dock] a:visible');
  await expect(links).toHaveCount(2);
  await expect(page.locator('[data-overview-map]:visible, .maplibregl-canvas:visible').first()).toBeVisible();
  await page.mouse.move(180, 160);
  await expect(links).toHaveCount(2);
  await page.mouse.wheel(0, -150);
  await expect(links).toHaveCount(0, { timeout: 1500 });
});

test('a visible logo opens through the transparent margin of a neighbouring pin', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch input');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/map?cat=dinner&bezirk=mitte');
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  const pins = page.locator('[data-pin-pane] [data-spot-pin]');
  await expect(pins.first()).toBeVisible();
  const tap = await pins.evaluateAll(buttons => {
    for (const button of buttons) {
      const box = button.querySelector('img')!.getBoundingClientRect();
      const x = Math.round(box.left + box.width / 2), y = Math.round(box.top + box.height / 2);
      const stack = document.elementsFromPoint(x, y).filter(el => el.matches('[data-spot-pin]'));
      if (stack[0] === button || !stack.includes(button)) continue;
      const clear = stack.every(el => {
        const other = el.querySelector('img')!.getBoundingClientRect();
        return button === el || x < other.left || y < other.top || x > other.right || y > other.bottom;
      });
      if (clear) return { x, y, name: button.getAttribute('aria-label')! };
    }
  });
  expect(tap).toBeDefined();
  await page.touchscreen.tap(tap!.x, tap!.y);
  await expect(page.locator('[data-spot-preview] strong')).toHaveText(tap!.name);
  await page.locator('[data-preview-open]').tap();
  await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(tap!.name);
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
    // A single visible logo wins even inside several touch targets. Tap
    // where two actual logos overlap, independent of the current zoom.
    const rect = el.querySelector('img')!.getBoundingClientRect();
    for (const other of document.querySelectorAll('[data-spot-pin]')) {
      if (other === el) continue;
      const box = other.querySelector('img')!.getBoundingClientRect();
      const left = Math.max(rect.left, box.left), right = Math.min(rect.right, box.right);
      const top = Math.max(rect.top, box.top), bottom = Math.min(rect.bottom, box.bottom);
      if (right - left < 2 || bottom - top < 2) continue;
      const x = Math.round((left + right) / 2), y = Math.round((top + bottom) / 2);
      const hits = document.elementsFromPoint(x, y).map(hit => hit.closest('[data-spot-pin]'));
      if (hits.includes(el) && hits.includes(other)) return { x, y };
    }
  });
  expect(tap).toBeDefined();
  await page.touchscreen.tap(tap!.x, tap!.y);
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-detail-root]')).toHaveCount(0);
  await pin.tap();
  await expect(page.locator('[data-spot-preview] strong')).toHaveText(name);
  await page.locator('[data-preview-open]').tap();
  await expect(page.locator('[data-detail-root="restaurant"] h2').first()).toHaveText(name);
});

test('the detail gallery reuses the visible list photo', async ({ page }) => {
  await page.goto('/map', { waitUntil: 'domcontentloaded' });
  const row = page.locator('[data-list-row] [role=button]').first();
  const cover = row.locator('picture img').first();
  await row.scrollIntoViewIfNeeded();
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('cdn.sanity.io');
  const src = await cover.evaluate((img: HTMLImageElement) => img.currentSrc);
  await row.click();
  const hero = page.locator('[data-detail-hero] [role=region] button img').first();
  await expect.poll(() => hero.evaluate((img: HTMLImageElement) => img.currentSrc), { timeout: 5000 }).toBe(src);
});

test('list to spot keeps the sharp overview until the destination streets are ready', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let tip = 0;
  const release = Promise.withResolvers<void>();
  await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
    json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/fixtures/test/{z}/{x}/{y}.pbf'], maxzoom: 14 },
  }));
  await page.route('https://tiles.openfreemap.org/fixtures/test/**', async route => {
    await release.promise;
    await route.fulfill({ status: 204 });
  });
  await page.goto('/map', { waitUntil: 'domcontentloaded' });
  if (isMobile) await requestPhoneOverview(page);
  const overview = page.locator('[data-overview-map] :is(.leaflet-tile-loaded, .leaflet-image-layer[src*="phone-"])').first();
  const canvas = page.locator('.maplibregl-canvas');
  await expect(overview).toBeVisible();
  try {
    const streets = page.waitForRequest('https://tiles.openfreemap.org/fixtures/test/**');
    await page.locator('[data-list-row] [role="button"]').first().click();
    await expect(page.locator('[data-detail-root="restaurant"]')).toBeVisible();
    await streets;
    await expect(canvas).toBeHidden({ timeout: 1000 });
    await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toBeHidden({ timeout: 1000 });
    await expect(overview).toBeVisible();
    const pin = page.locator('[data-overview-map] [data-spot-pin][aria-pressed=true]');
    await expect(pin).toBeVisible();
    await expect.poll(() => pin.evaluate(el => {
      const box = el.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('[data-spot-pin]') === el;
    })).toBe(true);
    tip = await pin.evaluate(el => el.getBoundingClientRect().bottom);
  } finally {
    release.resolve();
  }
  await expect(canvas).toBeVisible();
  await expect(page.locator('[data-overview-map]')).toHaveCount(0);
  const destination = page.locator('.maplibregl-marker [aria-pressed=true]');
  await expect(destination).toBeVisible();
  expect(Math.abs(await destination.evaluate(el => el.getBoundingClientRect().bottom) - tip)).toBeLessThan(3);
});

test('a Kreuzberg detail renders packaged streets without fetching remote vector tiles', async ({ page }) => {
  const local = new Set<string>();
  const remote: string[] = [];
  await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
    json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/version/{z}/{x}/{y}.pbf'], maxzoom: 14 },
  }));
  page.on('response', response => {
    const url = new URL(response.url());
    if (/\/basemap\/streets\/\d+-\d+\.pbf\.gz$/.test(url.pathname) && response.ok()) local.add(url.pathname);
    if (url.pathname.startsWith('/planet/')) remote.push(url.pathname);
  });
  await page.goto('/map?r=aris', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => local.size).toBeGreaterThan(0);
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toBeVisible();
  expect(remote).toEqual([]);
});

test('opening a spot requests vector streets at the destination zoom', async ({ page }) => {
  const zooms: number[] = [];
  await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
    json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/fixtures/test/{z}/{x}/{y}.pbf'], maxzoom: 14 },
  }));
  await page.route('https://tiles.openfreemap.org/fixtures/test/**', route => {
    zooms.push(Number(new URL(route.request().url()).pathname.split('/')[3]));
    return route.fulfill({ status: 204 });
  });
  await page.goto('/map?r=stoke', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toBeVisible();
  await expect.poll(() => zooms.length).toBeGreaterThan(0);
  expect(zooms[0]).toBe(14);
});

test('neighbouring pins keep the street zoom during the whole pan', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone spot sheet.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
    json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'], maxzoom: 14 },
  }));
  const intermediate: string[] = [];
  await page.route('https://tiles.openfreemap.org/planet/test/**', route => {
    intermediate.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 204 });
  });
  await page.goto('/map?r=aris');
  const pin = (name: string) => page.locator('.maplibregl-marker').getByRole('button', { name, exact: true });
  await expect(pin("Ari's")).toHaveAttribute('aria-pressed', 'true');
  // The first background tap leaves more room for the map.
  await page.touchscreen.tap(155, 80);
  await expect(page.locator('[data-map-body]')).toHaveAttribute('data-map-snap', 'peek');
  for (const name of ['LA MAISON', "Ari's", 'LA MAISON']) {
    const next = pin(name);
    await next.tap();
    await expect(next).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => next.evaluate(node => {
      const box = node.getBoundingClientRect();
      return Math.abs(box.left + box.width / 2 - window.innerWidth / 2);
    })).toBeLessThan(2);
  }
  expect(intermediate).toEqual([]);
});

test.describe('phone spot map', () => {
  test.use({ viewport: { width: 360, height: 780 }, screen: { width: 360, height: 780 } });

  test('loads streets under the sheet only when the grip uncovers them', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'The desktop panel sits beside the map.');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const tiles = new Set<string>();
    await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
      json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/fixtures/test/{z}/{x}/{y}.pbf'], maxzoom: 14 },
    }));
    await page.route('https://tiles.openfreemap.org/fixtures/test/**', route => {
      tiles.add(route.request().url());
      return route.fulfill({ status: 204 });
    });
    await page.goto('/map?r=stoke', { waitUntil: 'domcontentloaded' });
    const pin = page.locator('.maplibregl-marker [aria-pressed=true]');
    const canvas = page.locator('.maplibregl-canvas');
    // The top extends behind the address bar. Only the bottom moves with the grip.
    const bottom = () => canvas.evaluate(el => el.getBoundingClientRect().bottom);
    const tip = () => pin.evaluate(el => el.getBoundingClientRect().bottom);
    await expect(pin).toBeVisible();
    await expect.poll(() => tiles.size).toBeGreaterThanOrEqual(4);
    expect(await bottom()).toBeLessThan(420);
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
    await expect.poll(bottom).toBeGreaterThanOrEqual(780);
    await expect.poll(() => tiles.size).toBe(6);
    await expect.poll(async () => Math.abs(await tip() - y)).toBeLessThan(2);
    await drag(-travel);
    await expect.poll(bottom).toBeLessThan(420);
    await expect.poll(async () => Math.abs(await tip() - y)).toBeLessThan(2);
  });
});

test('phone streets become interactive while the provider manifest is still pending', async ({ isMobile, page }) => {
  test.skip(!isMobile, 'Automatic street preparation is phone only.');
  await page.setViewportSize({ width: 390, height: 780 });
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  await page.route('https://tiles.openfreemap.org/planet', async route => {
    requested.resolve();
    await held.promise;
    await route.fulfill({ json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'], maxzoom: 14 } });
  });
  try {
    await page.goto('/map', { waitUntil: 'domcontentloaded' });
    await requested.promise;
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
    await expect(page.locator('[data-overview-map]')).toHaveCount(0);
    const pin = page.locator('.maplibregl-marker [data-spot-pin]').first();
    await expect(pin).toBeAttached();
    const position = () => pin.evaluate(node => node.getBoundingClientRect().left);
    const before = await position();
    await page.locator('.maplibregl-canvas').focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => Math.abs(await position() - before)).toBeGreaterThan(15);
  } finally {
    held.resolve();
  }
});

test('the nearer logo wins inside two overlapping logos without an extra zoom', async ({ page, isMobile }) => {
  // Keep the measured logos on the same renderer through the tap.
  await page.addInitScript(enableDataSaver);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/map');
  await tapNearerLogo(page, isMobile, '[data-overview-map]');
});

test('the nearer logo wins after direct phone street startup', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Automatic street startup on phones');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/map');
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-opening-map], [data-overview-map], [inert] .maplibregl-canvas')).toHaveCount(0);
  await tapNearerLogo(page, isMobile, '[data-pin-pane]');
});

async function tapNearerLogo(page: Page, isMobile: boolean, surface: string) {
  const pins = page.locator(surface + ' [data-spot-pin]');
  await expect(pins.first()).toBeVisible();
  // The final marker batch offsets overlapping artwork. Measure only
  // after that pass, so a logo cannot move between sampling and tapping.
  await expect(pins.and(page.locator('[data-pin-side]')).first()).toBeAttached();
  const tap = await pins.evaluateAll(buttons => {
    for (const button of buttons) {
      const box = button.querySelector('img')!.getBoundingClientRect();
      const x = Math.round(box.left + box.width / 2), y = Math.round(box.top + box.height / 2);
      if (x < 15 || x > innerWidth - 15 || y < 90 || y > innerHeight - 40) continue;
      const front = document.elementFromPoint(x, y)?.closest('[data-spot-pin]');
      if (!front || front === button) continue;
      const stack = document.elementsFromPoint(x, y).filter(el => el.matches('[data-spot-pin]'));
      if (!stack.includes(button)) continue;
      const other = front.querySelector('img')!.getBoundingClientRect();
      if (x <= other.left || y <= other.top || x >= other.right || y >= other.bottom) continue;
      if (stack.every(el => {
        if (el === button) return true;
        const r = el.querySelector('img')!.getBoundingClientRect();
        return Math.hypot(x - r.x - r.width / 2, y - r.y - r.height / 2) > 5;
      })) return { x, y, id: button.getAttribute('data-spot-pin')! };
    }
  });
  expect(tap).toBeDefined();
  if (isMobile) await page.touchscreen.tap(tap!.x, tap!.y);
  else await page.mouse.click(tap!.x, tap!.y);
  await expect(page.locator('[data-spot-preview]')).toHaveAttribute('data-spot-preview', tap!.id);
  await expect(page.locator('[role=dialog]:visible')).toHaveCount(0);
}

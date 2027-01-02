import sharp from 'sharp';
import { expect, requestPhoneOverview, test } from './test';

test.describe('phone hero artwork', () => {
  const phone = { width: 390, height: 844 };
  test.use({ viewport: phone, screen: phone, deviceScaleFactor: 2 });

  for (const path of ['/', '/en']) {
    test(`uses compact card files on ${path}`, async ({ page }) => {
      await page.goto(path);
      for (const name of ['beef', 'sabich', 'back', 'fish']) {
        const card = page.locator(`[data-hero-card="${name}"] img`);
        await expect.poll(() => card.evaluate((img: HTMLImageElement) =>
          img.complete && img.naturalWidth > 0 ? new URL(img.currentSrc).pathname : ''
        )).toMatch(/-360\.webp$/);
      }
    });
  }
});

for (const path of ['/map', '/en/map']) {
  test(`phone vector startup keeps the first map until the streets are ready at ${path}`, async ({ page, isMobile }) => {
    test.skip(!isMobile);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { effectiveType: '3g', downlink: 2 } });
    });
    const image = Promise.withResolvers<void>();
    let styleRequested = false;
    const style = Promise.withResolvers<void>();
    await page.route('**/phone-vector.svg.gz*', async route => {
      await image.promise;
      await route.continue();
    });
    await page.route('**/basemap/style*.json*', async route => {
      styleRequested = true;
      await style.promise;
      await route.continue();
    });
    const overview: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/map-overview.')) overview.push(request.url());
    });
    const canvas = page.locator('.maplibregl-canvas');
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('[inert] .maplibregl-canvas')).toBeAttached();
      const delay = await page.evaluate(() => {
        const entries = performance.getEntriesByType('resource');
        const loader = entries.find(e => e.name.includes('/chunks/start-'))!;
        const runtime = entries.find(e => e.name.includes('/chunks/webpack-'))!;
        return runtime.startTime - (loader.startTime + loader.duration);
      });
      await expect.poll(() => styleRequested).toBe(true);
      const artwork = page.waitForResponse('**/phone-vector.svg.gz*');
      image.resolve();
      expect((await artwork).ok()).toBe(true);
      await expect(page.locator('[data-phone-artwork]')).toBeVisible();
      // Keep the style pending across a slow transfer, with no user input.
      await page.waitForTimeout(2000);
      await expect(page.locator('[data-opening-pin]').first()).toBeVisible();
      await expect(canvas).toBeHidden();
      expect(overview).toEqual([]);
      expect(delay).toBeLessThan(2500);
    } finally {
      image.resolve();
      style.resolve();
    }
    await expect(canvas).toBeVisible();
    await expect(page.locator('.maplibregl-marker [data-spot-pin]').first()).toBeAttached();
    await expect(page.locator('[data-opening-map], [data-overview-map], [inert] .maplibregl-canvas')).toHaveCount(0);
    expect(overview).toEqual([]);
  });
}

test('a direct phone map reaches interactive streets without the intermediate renderer', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 390, height: 844 });
  // An unavailable fallback must not hold up the normal WebGL startup.
  const held = Promise.withResolvers<void>();
  await page.route('**/map-overview.*.js*', async route => {
    await held.promise;
    await route.continue();
  });
  try {
    await page.goto('/en/map?utm_source=guide', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.maplibregl-marker [data-spot-pin]').first()).toBeAttached();
    await expect(page.locator('[data-opening-map], [data-overview-map], [inert] .maplibregl-canvas')).toHaveCount(0);
  } finally {
    held.resolve();
  }
});

for (const path of ['/map', '/en/map']) {
  for (const start of ['online', 'reconnected', 'offline zoom']) {
    test(`a phone without WebGL starts directly on the usable 2D map at ${path} (${start})`, async ({ page, isMobile }) => {
      test.skip(!isMobile);
      await page.addInitScript(offline => {
        if (offline) Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
        HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
          apply(target, canvas, args) {
            return args[0] === 'webgl2' ? null : Reflect.apply(target, canvas, args);
          },
        });
      }, start !== 'online');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const streetFiles: string[] = [];
      page.on('request', request => {
        if (/\/(maplibre-gl-worker|map-streets)\./.test(request.url())) streetFiles.push(request.url());
      });
      await page.goto(path);
      const overview = page.locator('[data-overview-map]');
      await expect(overview).toBeVisible();
      if (start === 'reconnected') await page.evaluate(() => {
        Reflect.deleteProperty(navigator, 'onLine');
        window.dispatchEvent(new Event('online'));
      });
      const pin = overview.locator('[data-spot-pin]').first();
      await expect(pin).toBeVisible();
      const position = () => pin.evaluate(el => el.getBoundingClientRect().left);
      const before = await position();
      await overview.focus();
      await page.keyboard.press('ArrowRight');
      await expect.poll(async () => Math.abs(await position() - before)).toBeGreaterThan(15);
      if (start === 'offline zoom') await page.keyboard.press('Equal');
      await expect(page.getByRole('status').filter({ hasText: /Straßendetails|Street detail/ })).toBeAttached();
      expect(errors).toEqual([]);
      expect(streetFiles).toEqual([]);
    });
  }
}

test('direct phone map avoids a second worker download with cache disabled', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium');
  const workers: string[] = [];
  await page.route('**/*', route => route.continue());
  page.on('request', request => {
    if (request.url().includes('maplibre-gl-worker')) workers.push(request.resourceType());
  });
  await page.goto('/map');
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  expect(workers).toEqual(['script']);
});

test.describe('restaurant photos on a phone', () => {
  // Auch mit dem flacheren 4:3-Testfoto liegt Must Eat außerhalb der Vorladezone.
  const phone = { width: 390, height: 680 };
  test.use({ viewport: phone, screen: phone, deviceScaleFactor: 2 });

  test('loads the cover at high priority without jumping to a desktop size', async ({ page }) => {
    const paper: string[] = [];
    page.on('request', request => {
      if (/\/(butterbrot|hero-paper(-phone)?|cover-wear-[ab])\.webp/.test(request.url())) paper.push(request.url());
    });
    await page.goto('/restaurant/bar-basta');
    const hero = page.locator('[data-spot-hero]');
    await expect(hero).toHaveAttribute('fetchpriority', 'high');
    const width = await hero.evaluate((img: HTMLImageElement) => Number(new URL(img.currentSrc).searchParams.get('w')));
    expect(width).toBeGreaterThanOrEqual(phone.width * 2);
    expect(width).toBeLessThanOrEqual(828);
    await expect(page.locator('article figure img:not([data-spot-hero])').first()).toHaveAttribute('loading', 'lazy');
    expect(paper).toEqual([]);
    await page.locator('#must-eat').scrollIntoViewIfNeeded();
    await expect.poll(() => paper.some(url => url.includes('/butterbrot.webp'))).toBe(true);
    await expect(page.locator('#must-eat')).toHaveCSS('background-image', /butterbrot/);
  });
});

test.describe('hero artwork on a small tablet', () => {
  const tablet = { width: 668, height: 820 };
  test.use({ viewport: tablet, screen: tablet, deviceScaleFactor: 2 });

  test('shows the wide embedded slogan with a sharp wordmark', async ({ page }) => {
    await page.goto('/');
    const mark = page.locator('[data-hero-mark]');
    await expect(mark).toBeVisible();
    const resolution = await mark.evaluate(async (element) => {
      const image = new Image();
      const [source] = getComputedStyle(element).backgroundImage.match(/data:image\/webp;base64,[\w+/=]+/) ?? [];
      if (!source) throw new Error('Missing embedded hero wordmark');
      image.src = source;
      await image.decode();
      return image.naturalWidth / (element.clientWidth * devicePixelRatio);
    });
    expect(resolution).toBeGreaterThanOrEqual(1);
    const slogan = page.locator('[data-hub-hero] h1 [aria-hidden]:visible');
    await expect(slogan).toHaveCSS('background-image', /data:image\/webp/);
    const box = await slogan.boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(1235 / 140, 1);
  });
});

test('map video keeps the map visible while the first frame is loading', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const movie = Promise.withResolvers<void>();
  await page.route('**/pics/home-map/*.mp4', async route => {
    await movie.promise;
    await route.continue();
  });
  await page.goto('/about');
  const video = page.locator('video');
  try {
    await video.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(video).toHaveAttribute('src', /\.mp4$/);
    // Nur die Bildschirmmitte prüfen. Rahmen und Statusleiste sind auch bei leerem Video sichtbar.
    const box = (await video.boundingBox())!;
    const clip = {
      x: box.x + box.width * .2, y: box.y + box.height * .2,
      width: box.width * .6, height: box.height * .6,
    };
    await expect.poll(async () => {
      const shot = await page.screenshot({ clip, scale: 'css' });
      const { channels } = await sharp(shot).stats();
      return channels[0].stdev;
    }, { timeout: 3000 }).toBeGreaterThan(10);
  } finally {
    movie.resolve();
  }
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
  await expect(page.locator('video + img')).toBeHidden();
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`home loads magazine covers on approach (${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 823 });
    await page.emulateMedia({ reducedMotion });
    const fullImages = new Set<string>();
    const errors: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      const photo = url.origin === 'https://cdn.sanity.io' && url.pathname.startsWith('/images/') && Number(url.searchParams.get('w')) > 320;
      const illustration = /^\/pics\/magazine\/gouache-.*-(480|840)\.webp$/.test(url.pathname);
      if (photo || illustration) fullImages.add(url.href);
    });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await expect(page.locator('[data-hero-card]:visible')).toHaveCount(6);
    await expect(async () => {
      if (await page.locator('#burgerBtn').getAttribute('aria-expanded') !== 'true') await page.locator('#burgerBtn').click();
      await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.keyboard.press('Escape');
    const cover = page.locator('[data-hub-magazine] [data-progressive-image]').first();
    await cover.scrollIntoViewIfNeeded();
    await expect(cover).not.toHaveAttribute('data-preview-image');
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 160)).toBe(true);
    expect(fullImages).toContain(await cover.evaluate((img: HTMLImageElement) => img.currentSrc));
    expect(errors).toEqual([]);
  });
}

test('news keeps visible covers eager and loads later covers at low priority', async ({ page }) => {
  await page.goto('/news');
  const hero = page.locator('[data-current-issue] [data-magazine-cover] > [data-cover-look] img').first();
  await expect(hero).toBeVisible();
  await expect(hero).toHaveAttribute('loading', 'eager');
  const later = page.locator('[data-recent-issues] img[loading="lazy"]').first();
  await later.scrollIntoViewIfNeeded();
  await expect.poll(() => later.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test('later magazine photos remain visible without application JavaScript', async ({ page }) => {
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.goto('/news');
  const photos = page.locator('[data-recent-issues] img, [aria-labelledby="news-archive"] [data-magazine-cover] img');
  await expect(photos.first()).toBeAttached();
  await expect(page.locator('#news [data-preview-image]')).toHaveCount(0);
  for (const photo of [photos.first(), photos.nth(1), photos.last()]) {
    await expect(photo).toHaveAttribute('srcset', /\d+w/);
    await expect(photo).toHaveAttribute('loading', 'lazy');
    await photo.scrollIntoViewIfNeeded();
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  }
});

for (const path of ['/', '/news']) {
  test(`loads one compact paper texture on ${path}`, async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const requests: string[] = [];
    page.on('request', request => {
      const url = request.url();
      if (/\/(hero|magazine)-paper[^/]*\.webp/.test(url) ||
          (path === '/' && new URL(url).pathname === '/pics/paper/folded-white.webp')) {
        requests.push(url);
      }
    });
    await page.goto(path);
    if (path === '/news') {
      const grain = await page.locator('#news > header').evaluate(header => {
        const style = getComputedStyle(header, '::before');
        return [style.backgroundImage, style.backgroundRepeat];
      });
      expect(grain[0]).toContain('data:image/webp;base64,');
      expect(grain[1]).toBe('repeat');
      expect(requests).toEqual([]);
      return;
    }
    expect(requests).toHaveLength(1);
    const paper = await page.request.get(requests[0]);
    expect(paper.ok()).toBe(true);
    expect((await paper.body()).length).toBeLessThan(12 * 1024);
    await expect(page.locator('link[rel="preload"][as="image"]').evaluateAll(
      links => links.map(link => (link as HTMLLinkElement).href)
    )).resolves.toContain(requests[0]);
  });
}

test('the phone prioritizes the first recommendation on a category page', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://cdn.sanity.io/images/')) requests.push(request.url());
  });
  const response = await page.goto('/en/kategorie/pizza');
  expect(response?.headers().link).toContain('<https://cdn.sanity.io>; rel=preconnect');
  const lead = page.locator('#restaurants [data-spot-photo] img').first();
  await expect(lead).toHaveAttribute('fetchpriority', 'high');
  const preload = page.locator('head link[as="image"][imagesrcset*="cdn.sanity.io"]').first();
  await expect(preload).toHaveAttribute('fetchpriority', 'high');
  const url = new URL(await lead.evaluate((img: HTMLImageElement) => img.currentSrc));
  const width = Number(url.searchParams.get('w'));
  expect(width).toBeGreaterThan(0);
  expect(width).toBeLessThanOrEqual(1320);
  expect(Number(url.searchParams.get('h'))).toBe(Math.round(width * .75));
  expect(url.searchParams.get('q')).toBe('75');
  expect(await preload.getAttribute('imagesrcset')).toContain(url.href);
  expect(requests.filter(request => new URL(request).pathname === url.pathname)).toEqual([url.href]);
});

test('home prepares local phone streets after load and opens an interactive map', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 390, height: 844 });
  const provider: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).hostname === 'tiles.openfreemap.org') provider.push(request.url());
  });
  await page.goto('/');
  await page.waitForFunction(() => {
    const resources = performance.getEntriesByType('resource');
    return resources.filter(r => r.name.includes('/basemap/streets/')).length >= 4 &&
      resources.some(r => r.name.includes('maplibre-gl-worker'));
  });
  const firstTile = await page.evaluate(() => {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const tile = performance.getEntriesByType('resource').find(r => r.name.includes('/basemap/streets/'))!;
    return tile.startTime - navigation.loadEventStart;
  });
  expect(firstTile).toBeGreaterThanOrEqual(0);
  expect(provider).toEqual([]);
  await expect(page.locator('.maplibregl-canvas')).toHaveCount(0);
  await page.locator('#navMapBtn').tap();
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-opening-map], [data-overview-map], [inert] .maplibregl-canvas')).toHaveCount(0);
  await expect(page.locator('.maplibregl-marker [data-spot-pin]').first()).toBeAttached();
});

test('a background phone tab starts streets when visible without a gesture', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
  });
  await page.goto('/map');
  await expect(page.locator('[data-overview-map]')).toBeVisible();
  await expect(page.locator('.maplibregl-canvas')).toHaveCount(0);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  await expect(page.locator('[data-overview-map], [inert] .maplibregl-canvas')).toHaveCount(0);
});

test('map scripts and styles keep the same bytes and types with Brotli', async ({ page }) => {
  await page.goto('/map', { waitUntil: 'domcontentloaded' });
  const script = page.locator('head script[src*="/map-shared."]');
  await expect(script).toBeAttached();
  const css = await page.locator('head link[rel="stylesheet"][href*="/_next/static/css/"]').evaluateAll(
    links => links.map(link => (link as HTMLLinkElement).href)
  );
  expect(css.length).toBeGreaterThan(0);
  for (const url of [(await script.getAttribute('src'))!, ...css]) {
    const request = (encoding: string) => page.request.get(url, { headers: { 'Accept-Encoding': encoding } });
    const [compressed, plain] = await Promise.all([request('gzip, br'), request('identity, br;q=0')]);
    for (const response of [compressed, plain]) {
      expect(response.ok(), url).toBe(true);
      expect(response.headers()['vary']).toMatch(/accept-encoding/i);
      expect(response.headers()['content-type']).toContain(css.includes(url) ? 'text/css' : 'javascript');
    }
    expect(compressed.headers()['content-encoding']).toBe('br');
    expect(plain.headers()['content-encoding']).toBeUndefined();
    expect((await compressed.body()).equals(await plain.body()), url).toBe(true);
  }
});

test('the map loads the page and app in parallel without requesting bundled modules again', async ({ page }) => {
  const held = Promise.withResolvers<void>();
  const extra: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/_next/static/chunks/app/')) extra.push(path);
  });
  await page.route('**/_next/static/chunks/map-page.*', async route => {
    await held.promise;
    await route.continue();
  });
  try {
    const app = page.waitForResponse(response => response.url().includes('/chunks/main-app-'));
    await page.goto('/map', { waitUntil: 'commit' });
    expect((await app).ok()).toBe(true);
    await expect(page.locator('head script[src*="/map-page."]')).toBeAttached();
    await expect(page.locator('[data-map-burger]')).toBeVisible();
  } finally {
    held.resolve();
  }
  await page.waitForFunction(() => !window.finishEarlyMenu);
  expect(extra).toEqual([]);
});

test('the map starts the brand font before React and stays usable while fonts are pending', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const runtime = Promise.withResolvers<void>();
  const fonts = Promise.withResolvers<void>();
  const weights = new Set<string>();
  const requests: string[] = [];
  // Observe the head bootstrap even on a fast first paint. No paint timing
  // support is needed for this assertion (the fallback releases immediately).
  await page.addInitScript(() => {
    const observer = new MutationObserver(records => {
      if (records.some(r => r.attributeName === 'data-opening' && r.target === document.documentElement)) {
        performance.mark('map-opening-fallback');
        observer.disconnect();
      }
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-opening'] });
  });
  // Hold all application scripts, including Leaflet and the map controller.
  await page.route('**/_next/static/chunks/**', async route => {
    await runtime.promise;
    await route.continue();
  });
  await page.route('https://use.typekit.net/af/**', async route => {
    requests.push(route.request().url());
    weights.add(new URL(route.request().url()).searchParams.get('fvd') ?? '');
    await fonts.promise;
    await route.abort();
  });

  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect.poll(() => [...weights].sort()).toEqual(['n4', 'n7']);
    await expect(page.locator('head link[rel="preconnect"][href="https://use.typekit.net"]')).toHaveCount(1);
    await expect(page.locator('head link[rel="preload"][as="font"]')).toHaveCount(0);
    expect(new Set(requests).size).toBe(2);
    expect(await page.evaluate(() => performance.getEntriesByName('map-opening-fallback').length)).toBe(1);
    await expect(page.locator('html')).not.toHaveAttribute('data-opening');
    await expect(page.locator('[data-map-burger]')).toHaveCSS('font-family', /neue-haas/);
    expect(await page.evaluate(() => Boolean(window.finishEarlyMenu))).toBe(true);

    runtime.resolve();
    await page.waitForFunction(() => !window.finishEarlyMenu);
    await page.locator('[data-map-burger]').click();
    const menu = page.getByRole('dialog', { name: 'Navigation' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await page.getByRole('search').locator('label').click();
    await page.getByRole('searchbox').fill('Piz');
    await expect(page.locator('[data-map-search-suggestions]').getByRole('button').first()).toBeVisible();
    await expect(page.locator('[data-first-suggestions]')).toBeEmpty();
  } finally {
    runtime.resolve();
    fonts.resolve();
  }
});

test('the first frame requests the same sharp tiles as the interactive map', async ({ page, isMobile }) => {
  const width = isMobile ? 390 : 1440;
  await page.setViewportSize({ width, height: isMobile ? 844 : 940 });
  // The phone discards Leaflet as soon as the street canvas is ready.
  // Hold just the style while comparing the two opening surfaces.
  const streets = Promise.withResolvers<void>();
  if (isMobile) await page.route('**/basemap/style*.json*', async route => {
    await streets.promise;
    await route.continue();
  });
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/basemap/overview/')) requests.push(path.split('/').pop()!);
  });
  const stations = (surface: string) => page.locator(surface + ' [data-line]').evaluateAll(nodes =>
    nodes.filter(node => {
      const { x, y } = node.getBoundingClientRect();
      return x > 8 && x < innerWidth - 8 && y > 40 && y < innerHeight / 2;
    }).map(node => node.textContent).sort());
  let signs: Awaited<ReturnType<typeof stations>> = [];
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect(page.locator('[data-opening-pin]').first()).toBeVisible();
    if (isMobile) {
      signs = await stations('[data-opening-plane]');
      expect(signs.length).toBeGreaterThan(0);
    }
    const visible = isMobile ? [`phone-vector.svg.gz`] : [4398, 4399, 4400, 4401, 4402].flatMap(x => [2685, 2686, 2687, 2688, 2689].map(y => `${x}-${y}.webp`));
    await expect.poll(() => [...requests].sort(), { timeout: 3000 }).toEqual(visible);
  } finally {
    held.resolve();
  }
  if (isMobile) await requestPhoneOverview(page);
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  expect(new Set(requests).size).toBe(requests.length);
  if (isMobile) {
    expect(await stations('[data-overview-map]')).toEqual(signs);
    const phone = page.locator('.leaflet-image-layer[src*="phone-"]');
    await expect(phone).toBeVisible();
    await expect(phone).toHaveAttribute('src', /phone-vector\.svg\.gz/);
    await expect.poll(() => phone.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBe(512);
    expect(requests).toHaveLength(1);
    streets.resolve();
    return;
  }
  const tiles = page.locator('.leaflet-tile-loaded');
  await expect(tiles.first()).toHaveCSS('image-rendering', 'auto');
  expect(await tiles.evaluateAll(nodes => nodes.every(node =>
    node instanceof HTMLImageElement && node.naturalWidth === 768
  ))).toBe(true);
});

test('the filtered map promotes its first list photo only on desktop', async ({ page }) => {
  await page.goto('/map?cat=must-eats', { waitUntil: 'domcontentloaded' });
  const photo = page.locator('[data-list-row] picture img').first();
  const hint = page.locator('head link[as="image"][imagesrcset*="cdn.sanity.io"][media="(min-width: 1024px)"]');
  await expect(hint).toHaveAttribute('fetchpriority', 'high', { timeout: 3000 });
  await expect(hint).toHaveAttribute('imagesrcset', (await photo.getAttribute('srcset'))!);
  await expect(hint).toHaveAttribute('imagesizes', (await photo.getAttribute('sizes'))!);
});

test('the map preloads the full-resolution centre ahead of list photos', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto('/map', { waitUntil: 'domcontentloaded' });
  const centre = page.locator('link[rel="preload"][href*="/4400-2687.webp"]');
  await expect(centre).toHaveAttribute('fetchpriority', 'high');
  const firstPhoto = page.locator('[data-list-row] picture img').first();
  await expect(firstPhoto).toHaveAttribute('loading', 'eager');
  await expect(firstPhoto).toHaveAttribute('fetchpriority', 'low');
  const hrefCentre = (await centre.getAttribute('href'))!;
  const html = await response!.text();
  const head = html.slice(0, html.indexOf('</head>'));
  expect(head).toContain(hrefCentre);
  const index = html.indexOf('data-pin-index=');
  expect(index).toBeGreaterThan(html.indexOf('data-opening-pin='));
  expect(html.indexOf('data-opening-pin=')).toBeGreaterThan(html.indexOf('data-opening-tiles='));
  const phone = page.locator(`head link[rel="preload"][href*="/phone-vector.svg.gz"]`);
  await expect(phone).toHaveAttribute('fetchpriority', 'high');
  expect(await phone.evaluate(el => matchMedia((el as HTMLLinkElement).media).matches)).toBe(true);
  expect(await centre.evaluate(el => matchMedia((el as HTMLLinkElement).media).matches)).toBe(false);
  const artwork = await page.request.get((await phone.getAttribute('href'))!);
  expect(artwork.ok()).toBe(true);
  expect(artwork.headers()['content-type']).toContain('image/svg+xml');
  expect(artwork.headers()['content-encoding']).toBe('gzip');
  expect(await artwork.text()).toContain('<path');
  const tile = await page.request.get(hrefCentre);
  expect(tile.ok()).toBe(true);
  expect((await tile.body()).length).toBeLessThan(30 * 1024);
  for (const file of ['4401-2687', '4400-2686', '4401-2686']) {
    const edge = page.locator(`link[rel="preload"][href*="/${file}.webp"]`);
    await expect(edge).toHaveAttribute('fetchpriority', 'low');
  }
  expect(tile.headers()['cache-control']).toContain('immutable');
  const unversioned = await page.request.get(hrefCentre.split('?')[0]);
  expect(unversioned.headers()['cache-control']).toContain('max-age=3600');
});

test('public pages keep Firebase Auth out of their initial scripts', async ({ page }) => {
  const inspected = new Set<string>();
  for (const route of ['/restaurant/bar-basta', '/', '/map', '/news', '/en/kategorie/pizza']) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    // Include async and ordered startup scripts. Webpack marks transient
    // dynamic imports with data-webpack and removes them after download.
    await page.waitForFunction(() => !window.finishEarlyMenu);
    const urls = await page.locator('script[src*="/_next/static/chunks/"]:not([data-webpack])').evaluateAll(
      scripts => scripts.map(script => (script as HTMLScriptElement).src)
    );
    expect(urls.some(url => url.includes('/main-app-')), route).toBe(true);
    if (route === '/map') {
      expect(urls.some(url => url.includes('/map-page.'))).toBe(true);
      expect(urls.some(url => url.includes('/map-shared.'))).toBe(true);
    }
    for (const url of urls) {
      if (inspected.has(url)) continue;
      const response = await page.request.get(url);
      expect(response.ok(), url).toBe(true);
      expect((await response.text()).includes('@firebase/auth'), route).toBe(false);
      inspected.add(url);
    }
  }
});

test('opening pages paint before the runtime and hand off to React', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const route of ['/', '/news', '/map', '/en/kategorie/pizza', '/restaurant/engelbecken']) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !window.finishEarlyMenu);
    await expect(page.locator('html')).not.toHaveAttribute('data-opening');
    if (['/', '/news', '/map'].includes(route)) {
      await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json');
    }
    const timing = await page.evaluate(() => ({
      paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      runtime: performance.getEntriesByType('resource')
        .filter(entry => entry.name.includes('/_next/static/chunks/webpack-'))
        .map(entry => entry.startTime),
    }));
    expect(timing.runtime, route).toHaveLength(1);
    // Browsers without paint timing start immediately. Paint entries can be
    // rounded up to the nearest frame by the browser.
    if (browserName === 'chromium') expect(timing.runtime[0], route).toBeGreaterThanOrEqual(timing.paint - 16);
  }
  expect(errors).toEqual([]);
});

test('scrolling to featured photos releases them before hydration', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  const held = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/**', async route => {
    await held.promise;
    await route.continue();
  });
  try {
    await page.goto('/en/kategorie/pizza', { waitUntil: 'domcontentloaded' });
    const target = page.locator('[data-issue-spots="featured"] article + article [data-spot-photo]').first();
    await target.scrollIntoViewIfNeeded();
    const photo = target.locator('img');
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => Boolean(window.finishEarlyMenu))).toBe(true);
  } finally {
    held.resolve();
  }
  await page.waitForFunction(() => !window.finishEarlyMenu);
});

for (const path of ['/', '/map?r=material', '/news']) {
  test(`paper edges never make the entire cover wait for a network image: ${path}`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const cover = page.locator('[data-magazine-cover]:visible > [data-cover-look]').first();
    await cover.scrollIntoViewIfNeeded();
    // A pending CSS mask makes even the already rendered text transparent.
    // Playwright's visibility check alone cannot detect this.
    const mask = await cover.evaluate(element => getComputedStyle(element).maskImage);
    expect(mask).toContain('data:image/webp');
    expect(mask.match(/url\("(?!data:)[^"]+"/g)).toBeNull();
  });
}

test('featured and earlier issues are directly linked before hydration on phones', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.goto('/');
  const magazine = page.locator('[data-hub-magazine]');
  const links = magazine.locator('[data-home-issue]:visible');
  await expect(links).toHaveCount(7);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('href', /^\/news\/.+/);
    await link.click({ trial: true });
  }
});

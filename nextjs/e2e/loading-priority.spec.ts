import sharp from 'sharp';
import { expect, test } from './test';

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
  await page.goto('/');
  const video = page.locator('[data-hub-map-intro] video');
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
  await expect(page.locator('[data-hub-map-intro] video + img')).toBeHidden();
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`map video waits for its section and respects reduced motion (${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 823 });
    await page.emulateMedia({ reducedMotion });
    const requests: string[] = [];
    const fullPhotos: string[] = [];
    const errors: string[] = [];
    page.on('request', request => {
      if (/home-map\/[^/]+-de\.mp4/.test(request.url())) requests.push(request.url());
      if (request.url().startsWith('https://cdn.sanity.io/images/') && Number(new URL(request.url()).searchParams.get('w')) > 320) fullPhotos.push(request.url());
    });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await expect(page.locator('[data-hero-card]')).toHaveCount(3);
    await expect(async () => {
      if (await page.locator('#burgerBtn').getAttribute('aria-expanded') !== 'true') await page.locator('#burgerBtn').click();
      await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.keyboard.press('Escape');
    expect(requests).toEqual([]);
    expect(fullPhotos).toEqual([]);
    const section = page.locator('[data-hub-map-intro]');
    const video = section.locator('video');
    await video.scrollIntoViewIfNeeded();
    await expect(video).toBeInViewport();
    if (reducedMotion === 'reduce') {
      expect(requests).toEqual([]);
      await section.getByRole('button', { name: 'Video abspielen' }).click();
    }
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    expect(new Set(requests).size).toBe(1);
    const cover = page.locator('[data-hub-magazine] [data-progressive-image]').first();
    await cover.scrollIntoViewIfNeeded();
    await expect(cover).not.toHaveAttribute('data-preview-image');
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 160)).toBe(true);
    expect(fullPhotos.length).toBeGreaterThan(0);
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
  const photos = page.locator('[data-recent-issues] [data-progressive-image]');
  await expect(photos.first()).toBeAttached();
  const preview = page.locator('[data-progressive-image][data-preview-image]').first();
  await expect(preview).toBeAttached();
  for (const photo of await photos.or(preview).all()) {
    await photo.scrollIntoViewIfNeeded();
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    // Kleine Freisteller stehen bereits in Originalgröße im HTML.
    const width = await photo.evaluate((img: HTMLImageElement) => Number(new URL(img.src).searchParams.get('w')));
    expect(width).toBeGreaterThan(0);
    expect(width).toBeLessThanOrEqual(160);
    if (await photo.getAttribute('data-preview-image') === null) {
      await expect(photo).toHaveAttribute('srcset', /\d+w/);
    } else {
      expect(width).toBe(160);
      await expect(photo).not.toHaveAttribute('srcset');
    }
  }
});

for (const path of ['/', '/news']) {
  test(`loads one compact paper texture on ${path}`, async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const requests: string[] = [];
    page.on('request', request => {
      if (/\/(hero|magazine)-paper[^/]*\.webp/.test(request.url())) requests.push(request.url());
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

test('the phone loads only the matching cropped lead on a category page', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://cdn.sanity.io/images/')) requests.push(request.url());
  });
  const response = await page.goto('/en/kategorie/pizza');
  expect(response?.headers().link).toContain('<https://cdn.sanity.io>; rel=preconnect');
  const pack = page.locator('[data-category-pack] img');
  await expect(pack).toBeInViewport();
  await expect(pack).toHaveAttribute('fetchpriority', 'high');
  await expect(pack).toHaveAttribute('loading', 'eager');
  const lead = page.locator('main > header img[src*="cdn.sanity.io"]').first();
  await expect(lead).toHaveAttribute('fetchpriority', 'high');
  const preload = page.locator('head link[as="image"][imagesrcset*="cdn.sanity.io"]').first();
  await expect(preload).toHaveAttribute('fetchpriority', 'high');
  const url = new URL(await lead.evaluate((img: HTMLImageElement) => img.currentSrc));
  const width = Number(url.searchParams.get('w'));
  expect(width).toBeGreaterThan(0);
  expect(width).toBeLessThanOrEqual(960);
  expect(Number(url.searchParams.get('h'))).toBe(width);
  expect(url.searchParams.get('q')).toBe('65');
  expect(await preload.getAttribute('imagesrcset')).toContain(url.href);
  expect(requests.filter(request => new URL(request).pathname === url.pathname)).toEqual([url.href]);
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

test('the compact map gives the sharp centre precedence over the fallback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto('/map', { waitUntil: 'domcontentloaded' });
  const centre = page.locator('link[rel="preload"][href*="/2200-1343.webp"]');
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
  expect(html.indexOf('data-opening-pin=')).toBeGreaterThan(html.indexOf('<picture>'));
  const hints = response?.headers().link?.split(',') ?? [];
  const hint = hints.find(value => value.includes(hrefCentre));
  expect(hint).toContain('rel=preload');
  expect(hint).toContain('media="(max-width: 430px)"');
  const tile = await page.request.get(hrefCentre);
  expect(tile.ok()).toBe(true);
  expect((await tile.body()).length).toBeLessThan(30 * 1024);
  expect(tile.headers()['cache-control']).toContain('immutable');
  const unversioned = await page.request.get(hrefCentre.split('?')[0]);
  expect(unversioned.headers()['cache-control']).toContain('max-age=3600');
  const preview = page.locator('link[rel="preload"][href*="/opening-compact.webp"]');
  await expect(preview).toHaveAttribute('fetchpriority', 'low');
  const href = (await preview.getAttribute('href'))!;
  for (const theme of ['light', 'dark']) {
    const url = href.replace(/\/(light|dark)\//, `/${theme}/`);
    expect(url).toContain(`/overview/${theme}/`);
    const fallback = await page.request.get(url);
    expect(fallback.ok()).toBe(true);
    expect((await fallback.body()).length).toBeLessThan(20 * 1024);
    expect(fallback.headers()['cache-control']).toContain('immutable');
  }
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

test('the first issue is on top of the phone stack before hydration', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.goto('/');
  const stack = page.locator('[data-hub-magazine] ol').first();
  await stack.scrollIntoViewIfNeeded();
  await expect(stack.locator('li').nth(1)).not.toHaveCSS('transform', 'none');
  // Include the non-interactive issues in hit testing to check paint order.
  await page.addStyleTag({ content: '[data-hub-magazine] ol li { pointer-events: auto !important }' });
  expect(await stack.evaluate(list => {
    const first = list.firstElementChild!;
    const box = first.getBoundingClientRect();
    return first.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  })).toBe(true);
});

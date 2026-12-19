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

  test('loads the matching wordmark and skips the hidden mobile slogan', async ({ page }) => {
    const mobileSlogans: string[] = [];
    // Mobile Chromium can cancel a speculative fetch after applying the viewport.
    page.on('requestfinished', request => {
      if (request.url().includes('slogan-mobile.webp')) mobileSlogans.push(request.url());
    });
    await page.goto('/');
    const mark = page.locator('[data-hero-mark]');
    await expect(mark).toBeVisible();
    const { selected, required } = await mark.evaluate((img: HTMLImageElement) => ({
      selected: Number(new URL(img.currentSrc).searchParams.get('w')),
      required: img.clientWidth * devicePixelRatio,
    }));
    expect(selected).toBeGreaterThanOrEqual(required);
    expect(selected).toBeLessThanOrEqual(750);
    await expect.poll(() => page.locator('picture img[src*="slogan-mobile.webp"]')
      .evaluate((img: HTMLImageElement) => img.currentSrc)).toMatch(/^data:/);
    expect(mobileSlogans).toEqual([]);
  });
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`map video waits for its section and respects reduced motion (${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 823 });
    await page.emulateMedia({ reducedMotion });
    const requests: string[] = [];
    const fullPhotos: string[] = [];
    const errors: string[] = [];
    page.on('request', request => {
      if (/map-demo-de\.mp4/.test(request.url())) requests.push(request.url());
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
  await expect(page.locator('[data-category-pack] img')).toHaveAttribute('fetchpriority', 'low');
  const preload = page.locator('head link[as="image"][media^="(max-width"][imagesrcset*="cdn.sanity.io"]');
  await expect(preload).toHaveAttribute('fetchpriority', 'high');
  const lead = page.locator('[data-spot-card] [data-spot-photo] img').first();
  const url = new URL(await lead.evaluate((img: HTMLImageElement) => img.currentSrc));
  const width = Number(url.searchParams.get('w'));
  expect(width).toBeGreaterThan(0);
  expect(width).toBeLessThanOrEqual(960);
  expect(Number(url.searchParams.get('h'))).toBe(Math.round(width / 1.6));
  expect(url.searchParams.get('q')).toBe('60');
  expect(await preload.getAttribute('imagesrcset')).toContain(url.href);
  expect(requests.filter(request => new URL(request).pathname === url.pathname)).toEqual([url.href]);
});

test('the compact map gives the sharp centre precedence over the fallback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto('/map', { waitUntil: 'domcontentloaded' });
  const centre = page.locator('link[rel="preload"][href*="/2200-1343.webp"]');
  await expect(centre).toHaveAttribute('fetchpriority', 'high');
  const hrefCentre = (await centre.getAttribute('href'))!;
  const hints = response?.headers().link?.split(',') ?? [];
  const hint = hints.find(value => value.includes(hrefCentre));
  expect(hint).toContain('rel=preload');
  expect(hint).toContain('media="(max-width: 430px)"');
  const tile = await page.request.get(hrefCentre);
  expect(tile.ok()).toBe(true);
  expect((await tile.body()).length).toBeLessThan(40 * 1024);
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
    const urls = await page.locator('script[async][src*="/_next/static/chunks/"]').evaluateAll(
      scripts => scripts.map(script => (script as HTMLScriptElement).src)
    );
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      if (inspected.has(url)) continue;
      const response = await page.request.get(url);
      expect(response.ok(), url).toBe(true);
      expect((await response.text()).includes('@firebase/auth'), route).toBe(false);
      inspected.add(url);
    }
  }
});

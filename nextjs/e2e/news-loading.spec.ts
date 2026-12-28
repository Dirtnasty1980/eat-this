import { expect, test } from './test';

test('magazine covers stay anchored when the page preview opens', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/news');
  const covers = page.locator('[data-magazine-cover]');
  await expect(covers.first()).toBeVisible();
  expect(await covers.evaluateAll(nodes =>
    nodes.some(node => getComputedStyle(node).willChange.includes('translate'))
  )).toBe(false);
  if (!await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)) return;

  const issue = page.locator('[data-current-issue]');
  const frame = issue.locator('[data-magazine-cover]');
  const position = () => frame.evaluate(el => {
    const cover = el.getBoundingClientRect();
    const link = el.closest('a')!.getBoundingClientRect();
    return [cover.left - link.left, cover.top - link.top];
  });
  const start = await position();
  await issue.hover();
  await expect(issue.locator('[data-issue-preview]')).toBeVisible();
  expect(await position()).toEqual(start);
  await page.mouse.move(1, 1);
  await expect(issue.locator('[data-sheet]')).toHaveCount(0);
  expect(await position()).toEqual(start);
});

for (const route of ['/news', '/en/news']) {
  test(`news loads without the homepage bundle: ${route}`, async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', request => {
      if (request.resourceType() === 'script') scripts.push(decodeURIComponent(request.url()));
    });
    await page.goto(route);
    const current = page.locator('[data-current-issue]');
    await expect(current).toBeVisible();
    const fan = page.locator('[data-insight-header] [data-magazine-cover]');
    await expect(fan.first()).toBeVisible();
    await expect(current.locator('[data-magazine-cover]')).toHaveCount(1);
    for (const photo of await current.locator('img[fetchpriority="high"]').all()) {
      await expect(photo).toHaveAttribute('loading', 'eager');
    }
    await expect(page.locator('[data-insight-header] a:not([data-current-issue]) img[fetchpriority="high"]')).toHaveCount(0);
    expect(scripts.filter(url => /\/\(spa\)\/page-[^/]+\.js/.test(url))).toEqual([]);
  });
}

test('the full magazine fan is visible before remote images or scripts arrive', async ({ page }) => {
  await page.route('https://cdn.sanity.io/**', route => route.abort());
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.goto('/news', { waitUntil: 'domcontentloaded' });
  const covers = page.locator('[data-insight-header] [data-magazine-cover]');
  await expect(covers).toHaveCount(3);
  for (const cover of await covers.all()) {
    await expect(cover).toBeVisible();
    const images = cover.locator('[data-cover-look] img');
    await expect(images.first()).toBeVisible();
    await expect.poll(() => images.evaluateAll(nodes => nodes.every(node =>
      node instanceof HTMLImageElement && node.complete && node.naturalWidth > 0
    ))).toBe(true);
  }
});

test('the first tap has the magazine layout before any scripts load', async ({ page }) => {
  await page.route('**/_next/static/**/*.js', route => route.abort());
  for (const route of ['/news', '/en/kategorie/pizza', '/restaurant/engelbecken']) {
    const response = await page.goto(route);
    expect(response?.headers().link).toContain('<https://use.typekit.net>; rel=preconnect; crossorigin');
    const css = await page.evaluate(() => Array.from(document.styleSheets)
      .filter(sheet => sheet.href?.startsWith(location.origin + '/_next/static/css/'))
      .flatMap(sheet => Array.from(sheet.cssRules, rule => rule.cssText)).join('\n'));
    expect(css).toContain('MagazineCover_cover');
    expect(css, route).toContain('MagazineOpen_overlay');
    expect(css, route).toContain('MagazineSheet_strip');
  }
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(`footer lettering with JavaScript ${javaScriptEnabled ? 'enabled' : 'disabled'}`, () => {
    test.use({ javaScriptEnabled });
    for (const route of ['/', '/news']) {
      test(`renders on arrival at the footer: ${route}`, async ({ page, browserName }, info) => {
        const lettering: string[] = [];
        let letteringLoaded = false;
        page.on('requestfinished', async request => {
          if (request.url().includes('/slogan-desktop.webp')) {
            letteringLoaded = (await request.response())?.ok() === true;
          }
        });
        page.on('request', request => {
          if (request.url().includes('/slogan-desktop.webp')) lettering.push(request.url());
        });
        await page.goto(route);
        await expect(page.locator('h1').first()).toBeVisible();
        // Chromium defers masks in skipped content; WebKit fetches them early.
        // Both engines must still render the lettering without application JS.
        if (browserName === 'chromium') expect(lettering).toEqual([]);
        const footer = page.locator('[data-site-footer]');
        await footer.scrollIntoViewIfNeeded();
        await expect.poll(() => letteringLoaded).toBe(true);
        const slogan = footer.locator('[class*="BrandSlogan_slogan"]');
        await expect(slogan).toBeInViewport();
        expect((await slogan.boundingBox())!.height).toBeGreaterThan(20);
        await page.screenshot({ path: `/tmp/eat-this-footer-${info.project.name}-${javaScriptEnabled}-${route === '/' ? 'home' : 'news'}.png` });
      });
    }
  });
}

test('the issue preview requests a cover-sized photo instead of the full article fallback', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Die Heftvorschau im Archiv erscheint nur bei Hover.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const image = 'https://cdn.sanity.io/images/test/production/preview-5184x6912.jpg';
  const widths: number[] = [];
  page.on('request', request => {
    if (request.url().startsWith(image)) widths.push(Number(new URL(request.url()).searchParams.get('w')));
  });
  await page.route(url => url.pathname.startsWith('/news/'), route => {
    const slug = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ contentType: 'text/html', body:
      `<main data-article-slug="${slug}"><article><header><img src="${image}?w=3840" /></header></article></main>` });
  });
  await page.goto('/news');
  const current = page.locator('[data-current-issue]');
  await current.hover();
  const preview = current.locator('[data-issue-preview] img');
  await expect(preview).toHaveAttribute('fetchpriority', 'low');
  await expect.poll(() => widths.length).toBeGreaterThan(0);
  const coverWidth = () => current.locator('[data-magazine-cover]').evaluate((el: HTMLElement) => el.offsetWidth);
  const initial = await coverWidth();
  await expect(preview).toHaveAttribute('sizes', `${initial}px`);
  await page.setViewportSize({ width: 800, height: 900 });
  await current.hover();
  const resized = await coverWidth();
  expect(resized).toBeLessThan(initial);
  await expect(preview).toHaveAttribute('sizes', `${resized}px`);
  expect(widths.every(width => width > 0 && width <= 1200)).toBe(true);
});

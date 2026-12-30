import { expect, test } from './test';

test('the first frame includes the logo, slogan, artwork and map link while images load', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/*', async route => {
    if (route.request().resourceType() === 'image') await pending;
    await route.fallback();
  });
  await page.route('**/_next/static/**/*.js', route => route.abort());
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const hero = page.locator('[data-hub-hero]');
    await expect(hero.getByRole('heading', { name: 'We tell you what to eat' })).toBeVisible();
    await expect(hero.getByRole('link', { name: 'Map öffnen' })).toBeInViewport({ ratio: 1 });
    const artwork = hero.locator('[data-hero-mark], h1 [aria-hidden], [data-hero-card] img[style]');
    await expect(artwork).toHaveCount(6);
    for (const layer of await artwork.all()) {
      await expect(layer).toHaveCSS('background-image', /data:image\/webp/);
    }
  } finally {
    release();
  }
});

for (const locale of ['de', 'en'] as const) {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`${locale} hero is usable without application JavaScript (${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.route('**/_next/static/**/*.js', route => route.abort());
      const prefix = locale === 'de' ? '' : '/en';
      await page.goto(prefix || '/', { waitUntil: 'domcontentloaded' });
      const hero = page.locator('[data-hub-hero]');
      const cards = hero.locator('a[data-hero-card]:visible');
      const narrow = await page.evaluate(() => matchMedia('(max-aspect-ratio: 6/5)').matches);
      await expect(cards).toHaveCount(narrow ? 6 : 7);
      const urls = await cards.evaluateAll(links => links.map(a => a.getAttribute('href')));
      expect(new Set(urls).size).toBe(urls.length);
      expect(urls).toContain(prefix + '/must-eats');
      for (const card of await cards.all()) {
        const image = card.locator('img');
        await expect(card).toHaveAccessibleName(/.+/);
        await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        await expect(image).toHaveCSS('transform', 'none');
      }
      const cta = hero.getByRole('link', { name: locale === 'de' ? 'Map öffnen' : 'Explore the map' });
      await expect(cta).toBeInViewport({ ratio: 1 });
      await expect(cta).toHaveAttribute('href', prefix + '/map');
      await cta.click();
      await expect(page).toHaveURL(prefix + '/map');
    });
  }
}

test('the cards drift as one group and stop together for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const wall = page.locator('[data-hero-wall]');
  const motion = await wall.evaluate(async el => {
    const [animation] = el.getAnimations();
    animation.pause();
    await animation.ready;
    const cards = Array.from(el.querySelectorAll('a')).filter(card => card.offsetWidth);
    const positions = (time: number) => {
      animation.currentTime = time;
      return cards.map(card => card.getBoundingClientRect().top);
    };
    // The animation starts halfway through the first pass.
    const { delay = 0, duration } = animation.effect!.getTiming();
    const start = delay + 2 * Number(duration);
    const from = positions(start);
    return positions(start + Number(duration)).map((top, index) => top - from[index]);
  });
  expect(motion[0]).toBeGreaterThan(0);
  expect(Math.max(...motion) - Math.min(...motion)).toBeLessThan(.1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(wall).toHaveCSS('animation-name', 'none');
});

test('one embedded line stays sharp when rotating the hero', async ({ page }) => {
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.goto('/');
  const slogan = page.locator('[data-hub-hero] h1 [aria-hidden]');
  await expect(slogan).toHaveCount(1);
  await expect(slogan).toHaveCSS('background-image', /data:image\/webp/);
  const source = await slogan.evaluate(el => getComputedStyle(el).backgroundImage);
  for (const [width, height] of [
    [320, 568], [375, 812], [439, 804], [667, 375], [710, 560], [600, 900], [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(slogan).toBeInViewport({ ratio: 1 });
    await expect(slogan).toHaveCSS('background-image', source);
    const box = (await slogan.boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(1235 / 140, 1);
    await expect(page.locator('[data-hero-actions] .et-btn')).toBeInViewport({ ratio: 1 });
  }
});

test('the first frame shares a single embedded wordmark across navigation, hero and covers', async ({ page }) => {
  await page.route('**/_next/static/**/*.js', route => route.abort());
  await page.goto('/');
  const marks = await page.evaluate(() => {
    const selectors = ['[data-nav-logo] > span', '[data-hero-mark]', '[data-hub-magazine] [data-cover-look]'];
    const values = selectors.map(selector =>
      getComputedStyle(document.querySelector(selector)!).getPropertyValue('--et-wordmark').trim()
    );
    const copies = [...document.styleSheets]
      .filter(sheet => sheet.href && new URL(sheet.href).origin === location.origin)
      .flatMap(sheet => [...sheet.cssRules])
      .filter(rule => rule instanceof CSSStyleRule && rule.style.getPropertyValue('--et-wordmark')).length;
    return { copies, shared: values.every(value => value === values[0] && value.includes('data:image/webp')) };
  });
  expect(marks).toEqual({ copies: 1, shared: true });
});

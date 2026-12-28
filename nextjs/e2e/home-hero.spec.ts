import { expect, test } from './test';

test('the first hero frame includes the logo, slogan and fan before image downloads', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() === 'image') await pending;
    await route.fallback();
  });
  await page.route('**/_next/static/**/*.js', (route) => route.abort());
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const hero = page.locator('[data-hub-hero]');
    await expect(hero.getByRole('heading', { name: 'We tell you what to eat' })).toBeVisible();
    await expect(hero.getByRole('link', { name: 'Auf der Map ansehen' })).toBeInViewport();
    const artwork = hero.locator('[data-hero-mark], h1 [aria-hidden]:visible, [data-hero-card] img');
    await expect(artwork).toHaveCount(5);
    for (const layer of await artwork.all()) {
      await expect(layer).toBeInViewport();
      const embedded = await layer.evaluate((element) =>
        getComputedStyle(element).backgroundImage.includes('data:image/webp;base64,')
      );
      expect(embedded).toBe(true);
    }
  } finally {
    release();
  }
});

for (const locale of ['de', 'en'] as const) {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`${locale} hero is open and usable before application JavaScript (${reducedMotion})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await page.route('**/_next/static/**/*.js', (route) => route.abort());
      await page.goto(locale === 'de' ? '/' : '/en', { waitUntil: 'domcontentloaded' });
      const headline = page.getByRole('heading', { level: 1, name: 'We tell you what to eat' });
      await expect(headline).toBeVisible();
      await expect(headline.locator('[aria-hidden]:visible')).toHaveCSS('animation-name', 'none');
      const cards = page.locator('[data-hero-card]');
      const images = cards.locator('img');
      await expect(cards).toHaveCount(3);
      await expect(cards.locator('button')).toHaveCount(2);
      await expect(cards.locator('a')).toHaveCount(1);
      await expect(images).toHaveCount(3);
      for (const image of await images.all()) {
        await expect(image).toBeVisible();
        await expect(image).toHaveJSProperty('complete', true);
        expect(await image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(
          0
        );
        await expect(image).toHaveCSS('transform', 'none');
      }
      await expect(images.first()).toHaveAttribute('fetchpriority', 'auto');
      await expect(images.nth(1)).toHaveAttribute('fetchpriority', 'high');
      await expect(images.last()).toHaveAttribute('fetchpriority', 'auto');
      const fan = await cards.evaluateAll((nodes) => {
        const deck = nodes[1].parentElement!.getBoundingClientRect();
        // Rotated bounding boxes include empty corners. Measure the actual
        // face and check that all three cards can be hit independently.
        return nodes.map((node, index) => {
          const transform = new DOMMatrixReadOnly(getComputedStyle(node).transform);
          const width = (node as HTMLElement).offsetWidth * Math.hypot(transform.a, transform.b);
          const hit = document.elementFromPoint(deck.x + deck.width * [.13, .5, .87][index], deck.y + deck.height / 2);
          return { width: width / deck.width, hit: hit?.closest('[data-hero-card]') === node };
        });
      });
      expect(fan.every(card => card.hit && card.width >= .5)).toBe(true);
      expect(fan[1].width).toBeGreaterThan(fan[0].width);
      expect(fan[1].width).toBeGreaterThan(fan[2].width);
      const cta = page.locator('[data-hero-actions] .et-btn');
      await expect(cta).toBeVisible();
      await expect(cta).toHaveText(locale === 'de' ? 'Auf der Map ansehen' : 'View on the map');
      const href = (await cards.nth(1).locator('a').getAttribute('href'))!;
      expect(href).toMatch(locale === 'en' ? /^\/en\/map\?r=.+/ : /^\/map\?r=.+/);
      await expect(cta).toHaveAttribute('href', href);
      await expect(page.locator('[data-hero-actions] h2')).toHaveText(/.+/);
      await cta.click();
      await expect(page).toHaveURL(href);
    });
  }
}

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

test('Remy stays behind the cards throughout the entrance and opens chat independently', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 665 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const hero = page.locator('[data-hub-hero]');
  const remy = hero.getByRole('button', { name: 'Mit Remy chatten' });
  await expect(remy).toBeVisible();
  const sample = await hero.evaluate(el => new Promise<{ clipped: boolean; popped: boolean; laughed: boolean }>(resolve => {
    const button = el.querySelector('[data-hero-remy]')!;
    const cards = [...el.querySelectorAll('[data-hero-card]')];
    const start = performance.now();
    const result = { clipped: true, popped: false, laughed: false };
    const measure = () => {
      const box = button.getBoundingClientRect();
      const cut = box.bottom;
      const front = cards[1].getBoundingClientRect();
      const frame = button.querySelector('[data-frame]')?.getAttribute('data-frame');
      if (frame === 'peek') result.popped = true;
      if (frame === 'laughPeak') result.laughed = true;
      if (getComputedStyle(button).overflow !== 'hidden' || cut <= front.top || cut >= front.bottom) result.clipped = false;
      for (let x = box.left + 2; x < box.right - 1; x += 3) {
        if (!document.elementFromPoint(x, cut - 1)?.closest('[data-hero-card]')) result.clipped = false;
      }
      if (result.laughed || performance.now() - start > 10000) resolve(result);
      else requestAnimationFrame(measure);
    };
    measure();
  }));
  expect(sample).toEqual({ clipped: true, popped: true, laughed: true });
  await remy.click();
  await expect(page.locator('#buddy-panel')).toBeVisible();
  await expect(page.locator('[data-buddy-intro] button').first()).toHaveCSS('border-radius', '2px');
});

test('Remy and the open fan stay accessible without motion', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('et-theme', 'dark'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.goto('/en');
  const hero = page.locator('[data-hub-hero]');
  const remy = hero.getByRole('button', { name: 'Chat with Remy' });
  for (const [width, height] of [[320,568], [390,844], [844,390], [1440,900]]) {
    await page.setViewportSize({ width, height });
    await expect(remy).toBeInViewport({ ratio: .99 });
    await expect(remy.locator('[data-frame], [data-glance]')).toHaveCount(0);
    await expect(hero.locator('[data-grip]')).toHaveCount(2);
    const placement = await remy.evaluate(button => {
      const drawing = button.querySelector('[data-peek] > span')!.getBoundingClientRect();
      const head = button.querySelector('img')!.parentElement!;
      return {
        offset: (head.getBoundingClientRect().top - drawing.top) / drawing.height,
        layoutOffset: head.offsetTop,
      };
    });
    expect(placement.offset).toBeCloseTo(0.055, 2);
    expect(placement.layoutOffset).toBe(0);
    await expect(hero.getByRole('link', { name: 'View on the map' })).toBeInViewport();
    await expect(hero.locator('[data-hero-card]')).toHaveCount(3);
  }
  const cards = hero.locator('[data-hero-deck] > div');
  await cards.nth(1).locator('a').press('ArrowRight');
  const last = cards.nth(2);
  await expect(last).toHaveAttribute('aria-current', 'true');
  await expect(last.locator('a')).toBeFocused();
  const href = (await last.locator('a').getAttribute('href'))!;
  expect(href).toMatch(/^\/en\/map\?r=.+/);
  await expect(hero.getByRole('link', { name: 'View on the map' })).toHaveAttribute('href', href);
  await last.locator('a').press('Enter');
  await expect(page).toHaveURL(href);
  await expect(page.locator('[data-detail-root="restaurant"]')).toBeVisible();
});

test('Remy glances at both neighbours while the three cards stay still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const remy = page.locator('[data-hero-remy] [data-peek]');
  const deck = page.locator('[data-hero-deck]');
  const front = deck.locator('[aria-current=true]');
  const id = await front.getAttribute('data-hero-card');
  for (const side of ['right', 'left']) {
    const hand = page.locator(`[data-grip="${side}"]`);
    await expect(hand).toHaveCSS('pointer-events', 'none');
    await expect(remy).toHaveAttribute('data-glance', side);
    const target = await hand.evaluate(el => {
      const r = el.getBoundingClientRect();
      return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height * .68)?.closest('[data-hero-card] button');
    });
    expect(target).toBe(true);
    await expect(front).toHaveAttribute('data-hero-card', id!);
    await expect(deck).not.toHaveAttribute('data-moving');
  }
});

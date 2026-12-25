import sharp from 'sharp';
import { expect, test, type Page } from './test';

async function blockAppScripts(page: Page) {
  await page.route('**/_next/static/**/*.js', route => route.abort());
}

test('the catalogue requests every available card without scrolling or hydration', async ({ page }) => {
  await blockAppScripts(page);
  await page.goto('/must-eats', { waitUntil: 'domcontentloaded' });
  const cards = page.locator('button[data-face="up"] img');
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(2);
  expect(await cards.evaluateAll(images => images.every(img => (img as HTMLImageElement).loading !== 'lazy'))).toBe(true);
});

test('the map starts with its selected Must Eat instead of the list', async ({ page }) => {
  await blockAppScripts(page);
  await page.goto('/map?me=mustead-main-6', { waitUntil: 'domcontentloaded' });
  const card = page.locator('[data-detail-root="must-eat"] button img[src*="/api/must-eat-image/mustead-main-6"]');
  await expect(card).toBeInViewport({ ratio: .85 });
  await expect(card).toHaveAttribute('src', /[?&]w=720(&|$)/);
  await expect(card).toHaveAttribute('fetchpriority', 'high');
});

test('map list card badges start loading as soon as the row appears', async ({ page }) => {
  await blockAppScripts(page);
  await page.goto('/map?cat=must-eats', { waitUntil: 'domcontentloaded' });
  const badges = page.locator('[class*="mustPeek"] img');
  await expect(badges.first()).toBeAttached();
  expect(await badges.evaluateAll(images => images.every(img => (img as HTMLImageElement).loading !== 'lazy'))).toBe(true);
});

test('all category directory cards have the same height without clipping their text', async ({ page, isMobile }) => {
  await blockAppScripts(page);
  await page.goto('/kategorie/pizza#alle', { waitUntil: 'domcontentloaded' });
  const cards = page.locator('#alle [data-spot-variant="directory"]');
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(1);
  for (const width of isMobile ? [320, 375, 390] : [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    const heights = await cards.evaluateAll(async rows => {
      await document.fonts.ready;
      return rows.map(row => {
        const card = row.firstElementChild!;
        return { height: card.getBoundingClientRect().height, overflow: card.scrollHeight - card.clientHeight };
      });
    });
    const sizes = heights.map(item => item.height);
    expect.soft(Math.max(...sizes) - Math.min(...sizes), String(width)).toBeLessThan(1);
    expect.soft(Math.max(...heights.map(item => item.overflow))).toBeLessThanOrEqual(1);
  }
});

test('a map card stays on screen through hydration until zoom opens', async ({ page }) => {
  await page.addInitScript(() => {
    let seen = false;
    function frame() {
      const card = document.querySelector('[data-detail-root="must-eat"] button img[src*="must-eat-image"]');
      if (seen && !card) document.documentElement.dataset.cardDisappeared = 'true';
      if (card) seen = true;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  const release = Promise.withResolvers<void>();
  await page.route('**/_next/static/chunks/map-controller*.js*', async route => {
    await release.promise;
    await route.continue();
  });
  try {
    await page.goto('/map?me=mustead-main-6', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Karte vergrößern', exact: true }).click();
  } finally {
    release.resolve();
  }
  await expect(page.getByRole('button', { name: 'Großansicht schließen', exact: true })).toBeVisible();
  expect(await page.locator('html').getAttribute('data-card-disappeared')).toBeNull();
});

test('paging before the full image arrives keeps the opening thumbnail on the departing card', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Uses the desktop pager');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const release = Promise.withResolvers<void>();
  await page.route('**/api/must-eat-image/mustead-main-6**', async route => {
    if (!new URL(route.request().url()).searchParams.has('w')) await release.promise;
    await route.continue();
  });
  try {
    await page.goto('/map?me=mustead-main-6');
    await page.getByRole('button', { name: 'Karte vergrößern', exact: true }).click();
    const zoom = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Großansicht schließen' }) });
    const thumbnail = await zoom.getByRole('img').getAttribute('src');
    expect(thumbnail).toContain('w=720');
    await zoom.evaluate(root => {
      const observer = new MutationObserver(() => {
        const image = root.querySelector('[aria-hidden="true"] img[alt=""]');
        if (image) {
          root.setAttribute('data-leaving-src', image.getAttribute('src')!);
          observer.disconnect();
        }
      });
      observer.observe(root, { subtree: true, childList: true });
    });
    await zoom.getByRole('button', { name: 'Nächste Karte', exact: true }).click();
    await expect(zoom).toHaveAttribute('data-leaving-src', thumbnail!);
  } finally {
    release.resolve();
  }
});

test('the catalogue keeps the chosen thumbnail visible until the large preview arrives', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop has a permanent side preview');
  // Give the pixel check a known pattern, independent of the current menu.
  await page.route('**/api/must-eat-image/**', route =>
    route.fulfill({ path: 'public/pics/card-back-360.webp', contentType: 'image/webp' })
  );
  await page.goto('/must-eats');
  await expect(page.locator('[data-preview] img')).toHaveAttribute('sizes', /32vw/);
  const button = page.locator('button[data-face="up"]').nth(1);
  const thumb = await button.locator('img').evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return img.currentSrc;
  });
  const release = Promise.withResolvers<void>();
  await page.evaluate(() => {
    document.addEventListener('load', event => {
      const image = event.target;
      if (image instanceof HTMLImageElement && image.closest('[data-preview]')) {
        image.dataset.loadedSrc = image.currentSrc;
      }
    }, true);
  });
  const started = Promise.withResolvers<void>();
  await page.route('**/api/must-eat-image/**', async route => {
    const url = route.request().url();
    if (new URL(url).pathname === new URL(thumb).pathname && url !== thumb) {
      started.resolve();
      await release.promise;
    }
    await route.fallback();
  });
  const preview = page.locator('[data-preview] img');
  try {
    await button.click();
    await started.promise;
    await expect(preview).toHaveAttribute('data-loaded-src', thumb);
    // Chromium can clear currentSrc while still painting the old candidate.
    // Check the actual centre of the card, away from its shadow and edges.
    const box = (await preview.boundingBox())!;
    const clip = {
      x: box.x + box.width / 2 - 80, y: box.y + box.height / 2 - 80,
      width: 160, height: 160,
    };
    const { channels } = await sharp(await page.screenshot({ clip })).stats();
    expect(Math.max(...channels.map(channel => channel.stdev))).toBeGreaterThan(12);
  } finally {
    release.resolve();
  }
  await expect.poll(async () => {
    const loaded = await preview.getAttribute('data-loaded-src');
    return loaded && new URL(loaded).pathname === new URL(thumb).pathname && loaded !== thumb;
  }).toBe(true);
});

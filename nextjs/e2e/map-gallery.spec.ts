import { expect, test } from './test';
import AxeBuilder from '@axe-core/playwright';

test('spot cover and Must Eat cards stay visible and tappable', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(isMobile ? '/map?r=bar-basta' : '/map?r=gazzo', { waitUntil: 'domcontentloaded' });
  const hero = page.locator('[data-detail-root="restaurant"] [data-detail-hero]');
  const cards = hero.locator('li button');
  await expect(cards.first()).toBeInViewport({ ratio: 1 });
  const photo = hero.locator('[data-h-scroll]');
  await expect(photo).toBeVisible();
  const box = (await photo.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(box.width * (isMobile ? 0.85 : 0.95));
  if (isMobile) {
    const label = (await hero.locator('.et-label-must-eat').boundingBox())!;
    // Measure the fan at its straight button edge, independent of the tilted corners.
    const edge = (await cards.first().boundingBox())!;
    const overlap = edge.y + edge.height - label.y;
    expect(overlap).toBeGreaterThanOrEqual(1);
    expect(overlap).toBeLessThanOrEqual(3);
  }
  const animations = () => cards.first().evaluate(button =>
    button.getAnimations({ subtree: true }).map(animation => animation.effect?.getTiming().iterations)
  );
  expect(await animations()).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(animations).toEqual([2]);
  await cards.first().click();
  await expect(page.locator('[data-detail-root="must-eat"]')).toBeVisible();
});

test('spot cover loads before the detail response', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/restaurant-detail/bar-basta', async route => {
    await pending;
    await route.continue();
  });
  const cover = page.locator('[data-detail-hero] img').first();
  let src: string;
  try {
    await page.goto('/map?r=bar-basta', { waitUntil: 'domcontentloaded' });
    await expect(cover).toBeVisible();
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    src = await cover.evaluate((img: HTMLImageElement) => img.currentSrc);
  } finally {
    release();
  }
  await expect(page.getByRole('button', { name: 'Bar Basta: Fotos 1/2' })).toBeVisible();
  await expect(cover).toHaveJSProperty('currentSrc', src);
});

for (const locale of ['de', 'en'] as const) {
  for (const reduced of [false, true]) {
    test(`restaurant gallery filmstrip ${locale}, reduced motion ${reduced}`, async ({ page, isMobile }, info) => {
      const english = locale === 'en';
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await page.goto(`${english ? '/en' : ''}/map?r=bar-basta`, { waitUntil: 'domcontentloaded' });
      const opener = page.getByRole('button', { name: `Bar Basta: ${english ? 'Photos' : 'Fotos'} 1/2`, exact: true });
      const browserGround = () => page.evaluate(() => ({
        html: ['background-color', 'color-scheme'].map(prop => [document.documentElement.style.getPropertyValue(prop), document.documentElement.style.getPropertyPriority(prop)]),
        body: ['background-color', 'color-scheme'].map(prop => [document.body.style.getPropertyValue(prop), document.body.style.getPropertyPriority(prop)]),
        meta: [...document.querySelectorAll('meta[name="theme-color"]')].map(el => el.getAttribute('content')),
      }));
      const beforeGallery = await browserGround();
      await opener.click();
      const gallery = page.getByRole('dialog', { name: `Bar Basta – ${english ? 'Photo gallery' : 'Fotogalerie'}`, exact: true });
      const close = gallery.getByRole('button', { name: english ? 'Close gallery' : 'Galerie schließen' });
      const photoRegion = gallery.getByRole('region', { name: english ? 'Browse photos' : 'Fotos durchblättern' });
      await expect(close).toBeVisible();
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(0, 0, 0)');
      await expect.poll(async () => (await browserGround()).meta).toEqual(['#000000']);
      const next = gallery.getByRole('button', { name: english ? 'Next photo' : 'Nächstes Foto', exact: true });
      const previous = gallery.getByRole('button', { name: english ? 'Previous photo' : 'Vorheriges Foto', exact: true });
      const first = gallery.getByRole('button', { name: english ? 'Photo 1 of 2' : 'Foto 1 von 2', exact: true });
      const second = gallery.getByRole('button', { name: english ? 'Photo 2 of 2' : 'Foto 2 von 2', exact: true });
      await expect(close).toBeFocused();
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await expect(previous).toHaveCount(0);
      await expect(next).toHaveCount(0);
      const photo = gallery.getByRole('img', { name: 'Bar Basta', exact: true });
      await expect(photo).toBeVisible();
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      // Das Titelfoto ist unser eigenes und steht ohne Nachweis.
      await expect(gallery.getByRole('link')).toHaveCount(0);
      await expect(gallery.getByText(/Eat This/i)).toHaveCount(0);
      await expect(gallery.locator('span').filter({ hasText: /^Bar Basta$/ })).toHaveCount(0);
      // Wait for the initial photo to settle in the track.
      await expect.poll(async () => {
        const bounds = (await photo.boundingBox())!;
        return Math.abs(bounds.x + bounds.width / 2 - page.viewportSize()!.width / 2);
      }).toBeLessThan(2);
      const photoBox = (await photo.boundingBox())!;
      const availableCenter = await photo.evaluate(img => {
        const slide = img.parentElement!.parentElement!;
        const bounds = slide.getBoundingClientRect();
        const style = getComputedStyle(slide);
        return bounds.y + (bounds.height + parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / 2;
      });
      expect(Math.abs(photoBox.y + photoBox.height / 2 - availableCenter)).toBeLessThan(2);
      await page.screenshot({ path: `/tmp/eat-this-gallery/refinement/${info.project.name}-${locale}-${reduced}.png` });

      if (isMobile) {
        const bounds = (await photo.boundingBox())!;
        const cdp = await page.context().newCDPSession(page);
        const y = bounds.y + bounds.height / 2;
        const start = bounds.x + bounds.width * 0.85;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] });
        for (let step = 1; step <= 10; step++) {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: start - bounds.width * 0.7 * step / 10, y }],
          });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach();
        await expect(second).toHaveAttribute('aria-pressed', 'true');
        await expect.poll(() => photoRegion.evaluate(track => Math.abs(track.scrollLeft - track.clientWidth))).toBeLessThan(1);
        await expect(close).toBeVisible();
        await first.click();
        await expect(first).toHaveAttribute('aria-pressed', 'true');
      }

      // Direct thumbnail selection updates both photograph and attribution.
      await second.click();
      await expect(second).toHaveAttribute('aria-pressed', 'true');
      await expect(gallery.getByRole('status')).toHaveText(english ? 'Photo 2 of 2' : 'Foto 2 von 2');
      const credit = gallery.getByRole('link');
      await expect(credit).toHaveText('BAR BASTA');
      expect(await credit.evaluate(el => getComputedStyle(el).fontFamily)).toContain('neue-haas-grotesk');
      await expect.poll(async () => {
        const image = await gallery.getByRole('img').filter({ visible: true }).first().boundingBox();
        const label = await credit.boundingBox();
        const strip = await first.boundingBox();
        return !!image && !!label && !!strip
          && label.x > page.viewportSize()!.width / 2
          && label.y >= image.y + image.height
          && Math.abs(label.x + label.width - image.x - image.width) < 2
          && label.y + label.height < strip.y;
      }).toBe(true);

      // Reflow must retain the chosen photo (especially phone rotation).
      const viewport = page.viewportSize()!;
      await page.setViewportSize({ width: viewport.height, height: viewport.width });
      await expect(second).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => gallery.getByRole('img').filter({ visible: true }).first().evaluate((img) => {
        const bounds = img.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= window.innerWidth;
      })).toBe(true);
      await page.setViewportSize(viewport);
      await expect(second).toHaveAttribute('aria-pressed', 'true');

      // Keyboard paging keeps focus on the photo track on every viewport.
      await first.click();
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await close.focus();
      await page.keyboard.press('Tab');
      await expect(photoRegion).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(second).toHaveAttribute('aria-pressed', 'true');
      await expect(photoRegion).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await expect(photoRegion).toBeFocused();

      // Tab wraps inside the dialog; hidden slides cannot receive focus.
      await close.focus();
      await page.keyboard.press('Shift+Tab');
      await expect(second).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      const a11y = await new AxeBuilder({ page })
        .include('[role="dialog"][aria-modal="true"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(a11y.violations).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(gallery).toHaveCount(0);
      await expect.poll(browserGround).toEqual(beforeGallery);
      await expect(opener).toBeFocused();
      const secondOpener = page.getByRole('button', {
        name: `Bar Basta: ${english ? 'Photos' : 'Fotos'} 2/2`, exact: true,
      });
      await secondOpener.click();
      await expect(second).toHaveAttribute('aria-pressed', 'true');
      await expect(gallery.getByRole('status')).toHaveText(english ? 'Photo 2 of 2' : 'Foto 2 von 2');
      if (isMobile) {
        const bounds = (await gallery.getByRole('img').filter({ visible: true }).first().boundingBox())!;
        const cdp = await page.context().newCDPSession(page);
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        const swipe = async (distance: number, cancel = false) => {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          for (let step = 1; step <= 10; step++) {
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchMove', touchPoints: [{ x: x + step, y: y + distance * step / 10 }],
            });
          }
          await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
        };
        await swipe(30);
        await expect(close).toBeVisible();
        await swipe(-120);
        await expect(close).toBeVisible();
        await swipe(140, true);
        await expect(close).toBeVisible();
        await swipe(140);
        await cdp.detach();
      } else {
        await close.click();
      }
      await expect(gallery).toHaveCount(0);
      await expect(secondOpener).toBeFocused();
      expect(errors).toEqual([]);
    });
  }
}

test('gallery reserves the photo and credit layout while the full image loads', async ({ page }, info) => {
  let releaseImages!: () => void;
  const imagesReady = new Promise<void>((resolve) => { releaseImages = resolve; });
  await page.route('https://cdn.sanity.io/images/**', async (route) => {
    await imagesReady;
    await route.fallback();
  });
  try {
    // The viewer can reuse a responsive photo already loaded by the sheet.
    // Delay from navigation onward to exercise a genuinely unloaded image.
    await page.goto('/map?r=bar-basta', { waitUntil: 'domcontentloaded' });
    const opener = page.getByRole('button', { name: 'Bar Basta: Fotos 1/2', exact: true });
    await expect(opener).toBeVisible();
    await opener.click();
    const gallery = page.getByRole('dialog', { name: 'Bar Basta – Fotogalerie', exact: true });
    const photo = gallery.getByRole('img', { name: 'Bar Basta', exact: true });
    await expect(photo).toBeAttached();
    expect(await photo.evaluate((img: HTMLImageElement) => img.complete)).toBe(false);
    // Das Titelfoto ist unser eigenes: ohne Nachweis, also keine Zeile darunter.
    await expect(gallery.getByRole('link')).toHaveCount(0);
    const before = (await photo.boundingBox())!;
    expect(before.width).toBeGreaterThan(200);
    expect(before.height).toBeGreaterThan(200);
    await page.screenshot({ path: `/tmp/eat-this-gallery/loading-${info.project.name}.png` });
    releaseImages();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    const after = (await photo.boundingBox())!;
    for (const dimension of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(before[dimension] - after[dimension]), `${dimension} must not jump after loading`).toBeLessThan(2);
    }
  } finally {
    releaseImages();
    await page.unrouteAll({ behavior: 'wait' });
  }
});

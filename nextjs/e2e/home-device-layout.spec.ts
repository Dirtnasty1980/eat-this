import { expect, test, type Locator, type Page } from './test';
import sharp from 'sharp';

// CSS viewport sizes, not a claim of physical-device coverage.
const viewports = [
  ['iphone', 390, 844], ['iphone-pro', 402, 874], ['iphone-pro-max', 440, 956],
  ['ipad-mini', 744, 1133], ['ipad-mini-classic', 768, 1024], ['ipad', 820, 1180], ['ipad-split-view', 540, 720],
] as const;

// React streams the page into hidden holders and then swaps them into <main>.
// Until that is done a section can exist twice, so a list taken earlier points
// at elements that later vanish.
async function openHome(page: Page) {
  await page.goto('/');
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
}

async function showSection(section: Locator) {
  await section.evaluate((element) => {
    const frame = element.closest<HTMLElement>('.app-pages');
    const scroller = frame && getComputedStyle(frame).overflowY === 'auto' ? frame : window;
    const scrollTop = scroller === window ? window.scrollY : (scroller as HTMLElement).scrollTop;
    scroller.scrollTo({ top: element.getBoundingClientRect().top + scrollTop - 52, behavior: 'instant' });
  });
}

for (const [device, width, height] of viewports) {
  test(`${device}: every home section fits in both orientations`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await openHome(page);
    await page.evaluate(() => document.fonts.ready);
    for (const orientation of ['portrait', 'landscape', 'portrait-return'] as const) {
      const viewport = orientation === 'landscape' ? { width: height, height: width } : { width, height };
      await page.setViewportSize(viewport);
      const sections = page.locator('main[data-hub] > section, [data-hub-starter]');
      for (const section of await sections.all()) {
        await showSection(section);
        // No shorter limit here: WebKit on the CI runners freezes for up to 10 s
        // while painting the magazine section, and the measurement waits for it.
        await expect.poll(() => section.evaluate(e => e.scrollWidth - e.clientWidth), { message: `${device} ${orientation}: section overflow` }).toBeLessThanOrEqual(2);
        const heading = section.locator('h2:not([class*="heroAccessible"])').first();
        if (await heading.count()) {
          const box = (await heading.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        }
      }
      const heroCard = page.locator('[data-hero-card="lamb"]').first();
      await expect.poll(async () => (await heroCard.boundingBox())?.width ?? 0).toBeGreaterThan(60);
      await expect(page.locator('[data-hub-hero] + [data-hub-magazine]')).toHaveCount(1);
      const remy = page.locator('[data-hub-fragremy]');
      await showSection(remy);
      const face = remy.locator('img[src*="remy.webp"]');
      await expect.poll(() => face.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      const faceBox = (await face.boundingBox())!;
      const stage = (await remy.boundingBox())!;
      const stacked = viewport.width < 600 && viewport.height >= viewport.width;
      await expect(remy.getByRole('heading')).toHaveAccessibleName(stacked ? 'Frag Remy.' : 'Hey, ich bin Remy.');
      if (stacked) {
        const form = (await remy.locator('form').boundingBox())!;
        const chips = (await remy.locator('[data-fragremy-chips]').boundingBox())!;
        expect(faceBox.y + faceBox.height * .75).toBeLessThan(form.y);
        expect(chips.y).toBeGreaterThan(form.y + form.height);
      }
      expect(faceBox.y + faceBox.height * .5, 'Remy’s face remains above the clipped lower edge').toBeLessThan(stage.y + stage.height);
      // For looking at locally; CI does not keep this folder.
      if (!process.env.CI && orientation !== 'portrait-return') {
        await page.screenshot({ path: `/tmp/eat-this-device-layout/${info.project.name}-${device}-${orientation}-remy.png` });
        await showSection(page.locator('[data-hub-hero]'));
        await page.screenshot({ path: `/tmp/eat-this-device-layout/${info.project.name}-${device}-${orientation}-cards.png` });
      }
    }
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`Remy deep link on a short phone opens on the portrait, home reload returns to the hero (${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.emulateMedia({ reducedMotion });
    await page.goto('/#hub-fragremy');
    await expect(page.locator('#hub-fragremy [data-mood]')).toBeInViewport({ ratio: .995, timeout: 5000 });
    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('[data-hub-hero]')).toBeInViewport();
  });
}

test('district links align left on desktop and stay centered on smaller screens', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  const area = page.locator('[data-hub-districts]');
  const heading = area.getByRole('heading', { name: 'Berlin entdecken.' });
  const names = area.locator('[data-district-names] a');
  await expect(names).toHaveCount(8);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [360, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    // Let the responsive grid settle before comparing positions across sections.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await showSection(area);
    await expect(heading).toBeVisible();
    const title = (await heading.boundingBox())!;
    const map = (await area.locator('[data-districts-map]').boundingBox())!;
    expect(title.y + title.height).toBeLessThan(map.y);
    const rows = await names.evaluateAll(links => links.map(link => link.getBoundingClientRect().toJSON()));
    const button = (await area.locator('a.et-btn').boundingBox())!;
    if (width < 600) {
      expect(Math.abs(button.x + button.width / 2 - width / 2)).toBeLessThan(1);
      expect(rows[0].top).toBeGreaterThan(map.y + map.height);
    } else {
      expect(rows[0].top).toBeGreaterThan(title.y + title.height);
      expect(Math.max(...rows.map(row => row.right))).toBeLessThan(map.x);
    }
    if (width >= 1024) {
      await expect(heading).toHaveCSS('text-align', 'left');
      const magazineTitle = (await page.locator('#home-magazine-title').boundingBox())!;
      expect(Math.abs(title.x - magazineTitle.x)).toBeLessThan(2);
      expect(Math.abs(button.x - title.x)).toBeLessThan(6);
    }
    for (const [index, row] of rows.entries()) {
      if (width >= 1024) {
        expect(Math.abs(row.x - button.x)).toBeLessThan(4);
      } else {
        expect(Math.abs(row.x + row.width / 2 - (button.x + button.width / 2))).toBeLessThan(1);
      }
      expect(row.height).toBeGreaterThanOrEqual(44);
      if (index) expect(row.top).toBeGreaterThanOrEqual(rows[index - 1].bottom);
    }
  }
});

test('Remy stays painted after returning to his section', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openHome(page);
  const remy = page.locator('[data-hub-fragremy]');
  await showSection(remy);
  await expect(remy.locator('[data-frame]')).toBeVisible();
  await showSection(page.locator('[data-hub-hero]'));
  await expect(remy.locator('[data-frame]')).toHaveCount(0);
  await showSection(remy);
  const portrait = remy.locator('[data-mood]');
  await portrait.scrollIntoViewIfNeeded();
  await expect(portrait.locator('[data-frame]')).toBeVisible();
  await expect.poll(() => portrait.evaluate(el =>
    Math.abs(el.firstElementChild!.getBoundingClientRect().top - el.getBoundingClientRect().top)
  )).toBeLessThan(1);
  const image = await portrait.screenshot({ scale: 'css' });
  const { data } = await sharp(image).resize(20, 20).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(data[(19 * 20 + 10) * 3]).toBeLessThan(100);
});

test('Remy input shows the focus ring for keyboard navigation only', async ({ page, isMobile }) => {
  await openHome(page);
  const stage = page.locator('[data-hub-fragremy]');
  await showSection(stage);
  const input = stage.getByRole('textbox');
  if (isMobile) await input.tap();
  else await input.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS('outline-style', 'none');
  await input.fill('Ramen');
  await expect(input).toHaveCSS('outline-style', 'none');
  await stage.locator('button[type="submit"]').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS('outline-style', 'solid');
});

test('Remy finishes the entrance on facial expressions when the gesture image fails', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/buddy/gestures.webp', route => route.abort());
  await openHome(page);
  const remy = page.locator('[data-hub-fragremy]');
  await showSection(remy);
  await expect(remy.locator('[data-frame]')).toBeVisible();
  await expect(remy.locator('[data-peek] > span')).toHaveCSS('translate', 'none');
  await expect(remy.locator('img[src="/buddy/remy.webp"]')).toBeVisible();
  await expect(remy.locator('[data-gesture]')).toHaveCount(0);
});

for (const width of [390, 744]) {
  test(`Remy is visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 744 ? 1133 : 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openHome(page);
    const section = page.locator('[data-hub-fragremy]');
    await showSection(section);
    await expect.poll(async () => {
      const face = await section.locator('img[src*="remy.webp"]').boundingBox();
      const stage = await section.boundingBox();
      return !!face && !!stage && face.y + face.height * .5 < stage.y + stage.height;
    }).toBe(true);
  });
}

test('Remy keeps the previous pose visible during a slow image request', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/buddy/shrug.webp', async route => {
    await held;
    await route.continue();
  });
  await openHome(page);
  await showSection(page.locator('[data-hub-fragremy]'));
  const portrait = page.locator('[data-remy-tap]');
  const visible = portrait.locator('picture img[data-ready]');
  const loadedSource = () => visible.evaluate((img: HTMLImageElement) => img.currentSrc);
  await portrait.click();
  await expect(visible).toBeVisible();
  expect(await loadedSource()).toMatch(/fries\.webp$/);
  try {
    await portrait.click();
    await expect(portrait.locator('picture')).toHaveCount(2);
    await expect(visible).toBeVisible();
    expect(await loadedSource()).toMatch(/fries\.webp$/);
  } finally {
    release();
  }
  await expect(portrait.locator('picture')).toHaveCount(1);
  await expect(visible).toBeVisible();
  expect(await loadedSource()).toMatch(/shrug\.webp$/);
});

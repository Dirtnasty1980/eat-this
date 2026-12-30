import { hasHydratedNode } from './hydration';
import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`starter preview sends seventeen backs away and keeps three fronts, reversible without signup (reduced ${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const scene = page.locator('[data-pack-preview]');
    const toggle = scene.getByRole('button');
    await scene.scrollIntoViewIfNeeded();
    if (reduced) {
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await toggle.click();
    }
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const faces = scene.locator('img[src*="must-eat-"]');
    const backs = scene.locator('img[src*="card-back-360"]');
    await expect(faces).toHaveCount(3);
    await expect(backs).toHaveCount(17);
    const cards = faces.or(backs);
    await expect.poll(() => cards.evaluateAll(all => all.every(el => (el as HTMLImageElement).naturalWidth > 0))).toBe(true);
    if (reduced) expect(await cards.first().evaluate(el => el.getAnimations().length)).toBe(0);
    await expect.poll(() => scene.evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length), { timeout: 8000 }).toBe(0);
    const bounds = (await scene.boundingBox())!;
    await expect(backs.filter({ visible: true })).toHaveCount(0);
    if (!reduced) {
      const paths = await backs.evaluateAll(cards => cards.map(card => {
        const { bottom, left, right } = card.getBoundingClientRect();
        return {
          out: bottom < 0 || right < 0 || left > innerWidth,
          opaque: getComputedStyle(card).opacity === '1',
          side: right < 0 ? 'left' : left > innerWidth ? 'right' : 'above',
        };
      }));
      expect(paths.every(path => path.out && path.opaque)).toBe(true);
      expect(new Set(paths.map(path => path.side))).toEqual(new Set(['left', 'right', 'above']));
    }
    const pack = (await scene.locator('img[src*="starter-pack-front"]').boundingBox())!;
    for (const card of await faces.all()) {
      await expect(card).toBeVisible();
      const rect = (await card.boundingBox())!;
      expect(rect.width).toBeGreaterThan(pack.width * .9);
      expect(rect.x).toBeGreaterThanOrEqual(bounds.x - 1);
      expect(rect.x + rect.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
      expect(rect.y).toBeGreaterThanOrEqual(bounds.y - 1);
    }
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#hub-starter input[type="email"]')).toHaveValue('');
    await expect(page).toHaveURL('/');
  });
}

test('starter pack remembers the first tap before hydration', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release!: () => void;
  const scripts = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/chunks/*.js*', async route => {
    await scripts;
    await route.continue();
  });
  const scene = page.locator('[data-pack-preview]');
  const toggle = scene.getByRole('button');
  try {
    await page.goto('/#hub-starter', { waitUntil: 'commit' });
    await scene.scrollIntoViewIfNeeded();
    expect(await toggle.evaluateAll(hasHydratedNode)).toBe(false);
    if (isMobile) await toggle.tap();
    else await toggle.click();
  } finally {
    release();
  }
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(scene.locator('img[src*="must-eat-"]:visible')).toHaveCount(3);
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#hub-starter input[type="email"]')).toHaveValue('');
});

test('a dish opens its own spot and the map button points to the overview', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const dish = page.locator('[data-hero-card="lamb"]');
  await expect(dish).toHaveAttribute('href', /^\/map\?r=.+/);
  const href = await dish.getAttribute('href');
  await expect(page.locator('[data-hero-actions] a')).toHaveAttribute('href', '/map');
  if (isMobile) await dish.tap();
  else await dish.click();
  await expect(page).toHaveURL(href!);
});

import { hasHydratedNode } from './hydration';
import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`starter pack prepares near the viewport (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const packRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('starter-pack-back.webp')) packRequests.push(request.url());
    });
    await page.goto('/');
    expect(packRequests).toHaveLength(0);
    const pack = page.locator('#hub-starter img[src*="starter-pack-front"]');
    await pack.scrollIntoViewIfNeeded();
    await expect.poll(() => packRequests.length).toBe(1);
    await expect
      .poll(() =>
        pack.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)
      )
      .toBe(true);
    // WebGL takes over when available; the flat art remains the fallback.
    await expect(page.locator('#hub-starter')).toBeVisible();
  });
}

test('touch scrolling leaves the hero without reflections', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch only');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const hero = page.locator('[data-hero-card]');
  await expect(hero).toHaveCount(3);
  for (const card of await hero.all()) {
    await card.dispatchEvent('pointerenter', { pointerType: 'touch' });
    await card.dispatchEvent('pointermove', { pointerType: 'touch' });
    await expect(card).not.toHaveAttribute('data-tilted');
  }
});

test('the mobile homepage keeps the selected magazine closed on scroll', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch only');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const section = page.locator('[data-hub-magazine]');
  const cover = section.locator('li[data-selected="true"] > a');
  const href = await cover.getAttribute('href');
  await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(cover).toBeInViewport();
  for (const direction of [1, -1]) {
    await page.evaluate(async sign => {
      for (let i = 0; i < 16; i++) {
        window.scrollBy({ top: sign * 12, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
      }
    }, direction);
    await expect(section.locator('[data-print], [data-sheet]')).toHaveCount(0);
    await expect(cover).toHaveAttribute('href', href!);
  }
});

test('mobile header responds to slow swipes and ignores small reversals', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile header');
  await page.goto('/');
  const nav = page.locator('#navbar');
  await expect.poll(() => nav.evaluateAll(hasHydratedNode)).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  const move = async (delta: number, steps: number) => page.evaluate(async ([delta, steps]) => {
    for (let i = 0; i < steps; i++) {
      window.scrollBy({ top: delta, behavior: 'instant' });
      await new Promise(requestAnimationFrame);
    }
  }, [delta, steps]);
  await move(3, 35);
  await expect(nav).toHaveAttribute('data-visibility', 'collapsed');
  await move(-2, 3);
  await expect(nav).toHaveAttribute('data-visibility', 'collapsed');
  await move(-3, 7);
  await expect(nav).toHaveAttribute('data-visibility', 'visible');
  await move(4, 6);
  await move(-4, 9);
  await expect(nav).toHaveAttribute('data-visibility', 'visible');
  await expect.poll(() => nav.evaluate(el => el.getBoundingClientRect().top)).toBeCloseTo(0);
});

import { hasHydratedNode } from './hydration';
import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`home artwork responds without blocking navigation (reduced ${reduced})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await expect.poll(() => page.locator('[data-hero-card]').evaluateAll(hasHydratedNode)).toBe(true);
    const hero = page.locator('[data-hero-card][aria-pressed=true]');
    if (!isMobile) {
      await hero.hover();
      if (reduced) {
        await expect(hero).not.toHaveAttribute('data-tilted');
      } else {
        await expect(hero).toHaveAttribute('data-tilted');
        await page.mouse.move(5, 5);
        await expect(hero).not.toHaveAttribute('data-tilted');
      }
    }
    const cards = page.locator('[data-hero-card]');
    const left = cards.first();
    if (isMobile) await left.tap({ position: { x: 40, y: 80 } });
    else await left.click({ position: { x: 40, y: 80 } });
    await expect(left).toHaveAttribute('aria-pressed', 'true');
    const dots = page.locator('[data-hero-actions] button');
    await expect(dots.first()).toHaveAttribute('aria-pressed', 'true');
    await dots.last().click();
    await expect(cards.last()).toHaveAttribute('aria-pressed', 'true');
    const id = await cards.last().getAttribute('data-hero-card');
    const cta = page.locator('[data-hero-actions] a');
    await expect(cta).toHaveAttribute('href', '/map?me=' + id);
    await cta.click();
    await expect(page).toHaveURL('/map?me=' + id);
    await expect(page.locator('[data-detail-root="must-eat"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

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

test('swiping the fan changes one recommendation at a time and keeps vertical scroll native', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('[data-hero-card]');
  const front = page.locator('[data-hero-card][aria-pressed=true]');
  const swipe = async (x: number, y: number) => {
    const box = (await front.boundingBox())!;
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + x, start.y + y, { steps: 6 });
    await page.mouse.up();
  };
  await expect(page.getByRole('group', { name: 'Must Eats', exact: true })).toHaveCSS('touch-action', /pan-y/);
  await expect.poll(() => page.locator('[data-hero-card]').evaluateAll(hasHydratedNode)).toBe(true);
  await swipe(-80, 5);
  await expect(cards.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await swipe(-80, 0);
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await swipe(45, 80);
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await swipe(80, 5);
  await expect(cards.nth(2)).toHaveAttribute('aria-pressed', 'true');
});

test('a finger can switch dishes or scroll from the fan to the magazine', async ({ page, context, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Native touch input through the Chrome protocol.');
  await page.goto('/');
  await expect.poll(() => page.locator('[data-hero-card]').evaluateAll(hasHydratedNode)).toBe(true);
  const cdp = await context.newCDPSession(page);
  const swipe = async (dx: number, dy: number) => {
    const front = page.locator('[data-hero-card][aria-pressed=true]');
    const box = (await front.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(-120, 10);
  const right = page.locator('[data-hero-card]').last();
  await expect(right).toHaveAttribute('aria-pressed', 'true');
  await swipe(8, -240);
  await expect(page.locator('[data-hub-magazine]')).toBeInViewport();
  await expect(right).toHaveAttribute('aria-pressed', 'true');
});

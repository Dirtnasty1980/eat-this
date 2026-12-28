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
    const slider = page.locator('[data-hero-actions] input[type=range]');
    await expect(slider).toHaveValue('1');
    const track = (await slider.boundingBox())!;
    const end = { position: { x: track.width - 3, y: track.height / 2 } };
    if (isMobile) await slider.tap(end);
    else await slider.click(end);
    await expect(slider).toHaveValue((await slider.getAttribute('max'))!);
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
  const slider = page.locator('[data-hero-actions] input[type=range]');
  const deck = page.locator('[data-hero-deck]');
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
  const last = (await slider.getAttribute('max'))!;
  expect(Number(last)).toBeGreaterThan(5);
  await swipe(-80, 5);
  await expect(slider).toHaveValue('3');
  await swipe(-80, 0);
  await expect(slider).toHaveValue('4');
  await swipe(45, 80);
  await expect(slider).toHaveValue('4');
  await swipe(80, 5);
  await expect(slider).toHaveValue('3');

  await slider.press('End');
  await expect(slider).toHaveValue(last);
  await expect(deck).not.toHaveAttribute('data-moving');
  await swipe(-80, 5);
  await expect(slider).toHaveValue('1');
  await swipe(80, 5);
  await expect(slider).toHaveValue(last);
  await expect(deck).not.toHaveAttribute('data-moving');
  await expect(front).toHaveAttribute('aria-pressed', 'true');
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`the fan follows a drag and returns on a short pull (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/');
    const deck = page.locator('[data-hero-deck]');
    const front = deck.locator('[aria-pressed=true]');
    await expect.poll(() => front.evaluateAll(hasHydratedNode)).toBe(true);
    const original = await front.getAttribute('data-hero-card');
    const box = (await front.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const center = () => front.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 70, y, { steps: 4 });
    if (reducedMotion === 'reduce') {
      expect(await center()).toBeCloseTo(x, 0);
      await expect(deck).not.toHaveAttribute('data-moving');
    } else {
      await expect(deck).toHaveAttribute('data-moving');
      expect(await center()).toBeLessThan(x - 30);
    }
    await page.mouse.move(x - 14, y, { steps: 3 });
    await page.mouse.up();
    await expect(deck).not.toHaveAttribute('data-moving');
    await expect(front).toHaveAttribute('data-hero-card', original!);
    expect(await center()).toBeCloseTo(x, 0);
  });
}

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
  const slider = page.locator('[data-hero-actions] input[type=range]');
  await expect(slider).toHaveValue('3');
  await swipe(8, -240);
  await expect(page.locator('[data-hub-magazine]')).toBeInViewport();
  await expect(slider).toHaveValue('3');
});

test('the fan delays extra images on vertical scroll and keeps each dish readable on image failure', async ({ page }) => {
  await page.route('**/api/must-eat-image/**', route => route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const deck = page.locator('[data-hero-deck]');
  await expect.poll(() => deck.evaluateAll(hasHydratedNode)).toBe(true);
  const front = deck.locator('[aria-pressed=true]');
  const box = (await front.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2, y - 70, { steps: 4 });
  await page.mouse.up();
  await expect(deck.locator('img')).toHaveCount(3);
  const slider = page.locator('[data-hero-actions] input[type=range]');
  const ids = new Set<string>();
  const count = Number(await slider.getAttribute('max'));
  for (let i = 1; i <= count; i++) {
    await slider.press(i === 1 ? 'Home' : 'ArrowRight');
    await expect(slider).toHaveValue(String(i));
    await expect(slider).toHaveAttribute('aria-valuetext', new RegExp('^' + i + ' von '));
    const id = (await front.getAttribute('data-hero-card'))!;
    ids.add(id);
    await expect(page.locator('[data-hero-actions] a')).toHaveAttribute('href', '/map?me=' + id);
  }
  expect(ids.size).toBe(count);
  const dish = await page.locator('[data-hero-actions] h2').innerText();
  const fallback = front.locator('[data-dish]');
  await expect(fallback).toHaveAttribute('data-dish', dish);
  await expect(fallback).toBeVisible();
  expect(await fallback.evaluate(el => getComputedStyle(el, '::before').backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
});

test('dragging the range selects a distant dish and updates the counter and map', async ({ page }) => {
  await page.goto('/en');
  const slider = page.getByRole('slider', { name: 'Choose a Must Eat' });
  await expect.poll(() => slider.evaluateAll(hasHydratedNode)).toBe(true);
  await slider.press('Home');
  await expect(slider).toHaveValue('1');
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 9, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 6, y, { steps: 12 });
  await page.mouse.up();
  const last = (await slider.getAttribute('max'))!;
  await expect(slider).toHaveValue(last);
  await expect(page.locator('[data-hero-actions]')).toContainText(last + ' / ' + last);
  await expect(page.locator('[data-hero-deck]')).not.toHaveAttribute('data-moving');
  const id = await page.locator('[data-hero-card][aria-pressed=true]').getAttribute('data-hero-card');
  await expect(page.locator('[data-hero-actions] a')).toHaveAttribute('href', '/en/map?me=' + id);
});

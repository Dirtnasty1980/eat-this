import { hasHydratedNode } from './hydration';
import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`home artwork centres a neighbour before opening its restaurant (reduced ${reduced})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await expect.poll(() => page.locator('[data-hero-card]').evaluateAll(hasHydratedNode)).toBe(true);
    const hero = page.locator('[data-hero-card][aria-current=true]');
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
    const deck = page.locator('[data-hero-deck]');
    const side = reduced ? deck.locator(':scope > div').nth(2) : deck.locator(':scope > div').first();
    const label = await side.locator('button').getAttribute('aria-label');
    const center = (await hero.boundingBox())!;
    await expect(side.locator('a')).toHaveCount(0);
    const box = (await deck.boundingBox())!;
    const x = box.x + box.width * (reduced ? .87 : .13);
    const y = box.y + box.height / 2;
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(side).toHaveAttribute('aria-current', 'true');
    await expect(deck).not.toHaveAttribute('data-moving');
    await expect(page).toHaveURL('/');
    const link = side.locator('a');
    await expect(link).toHaveAccessibleName(label!.replace(' – auswählen', ''));
    const href = (await link.getAttribute('href'))!;
    expect(href).toMatch(/^\/map\?r=.+/);
    await expect.poll(() => side.boundingBox()).toEqual(center);
    await expect(page.locator('[data-hero-actions] a')).toHaveAttribute('href', href);
    if (isMobile) await side.tap();
    else await side.click();
    await expect(page).toHaveURL(href);
    await expect(page.locator('[data-detail-root="restaurant"]')).toBeVisible();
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

test('the front card opens the restaurant on the map', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const front = page.locator('[data-hero-card][aria-current=true]');
  await expect.poll(() => front.evaluateAll(hasHydratedNode)).toBe(true);
  const href = (await front.locator('a').getAttribute('href'))!;
  await expect(page.locator('[data-hero-actions] a')).toHaveAttribute('href', href);
  if (isMobile) await front.tap();
  else await front.click();
  await expect(page).toHaveURL(href);
  await expect(page.locator('[data-detail-root="restaurant"]')).toBeVisible();
});

test('swiping the fan changes one recommendation at a time and keeps vertical scroll native', async ({ page }) => {
  await page.goto('/');
  const deck = page.locator('[data-hero-deck]');
  const front = page.locator('[data-hero-card][aria-current=true]');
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
  const cards = deck.locator(':scope > div');
  expect(await cards.count()).toBeGreaterThan(5);
  for (const [x, y, selected] of [[-80, 5, 2], [-80, 0, 3], [45, 80, 3], [80, 5, 2], [80, 0, 1], [80, 0, 0], [80, 0, -1], [-80, 0, 0]]) {
    await swipe(x, y);
    await expect(cards.nth(selected)).toHaveAttribute('aria-current', 'true');
    await expect(deck).not.toHaveAttribute('data-moving');
  }
  const href = (await front.locator('a').getAttribute('href'))!;
  const cta = page.locator('[data-hero-actions] a');
  await expect(cta).toHaveAttribute('href', href);
  await cta.click();
  await expect(page).toHaveURL(href);
  await expect(page.locator('[data-detail-root="restaurant"]')).toBeVisible();
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`the fan follows a drag and returns on a short pull (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/');
    const deck = page.locator('[data-hero-deck]');
    const front = deck.locator('[aria-current=true]');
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
    const face = front.locator('span').first();
    if (reducedMotion === 'reduce') {
      await expect(front).not.toHaveAttribute('data-held');
      await expect(face).toHaveCSS('transform', 'none');
    } else {
      await expect(front).toHaveAttribute('data-held', '');
      await expect(face).not.toHaveCSS('box-shadow', 'none');
    }
    await page.mouse.move(x - 70, y, { steps: 4 });
    if (reducedMotion === 'reduce') {
      expect(await center()).toBeCloseTo(x, 0);
      await expect(deck).not.toHaveAttribute('data-moving');
    } else {
      await expect(deck).toHaveAttribute('data-moving');
      expect(await center()).toBeLessThan(x - 30);
      const tilt = await front.evaluate(el => parseFloat((el as HTMLElement).style.getPropertyValue('--hold-y')));
      const localX = (x - 70 - await center()) / (await front.boundingBox())!.width;
      expect(Math.abs(tilt - localX * 14)).toBeLessThan(.35);
    }
    await page.mouse.move(x - 14, y, { steps: 3 });
    await page.mouse.up();
    await expect(deck).not.toHaveAttribute('data-moving');
    await expect(front).not.toHaveAttribute('data-held');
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
    const front = page.locator('[data-hero-card][aria-current=true]');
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
  await expect(page.locator('[data-hero-deck] > div').nth(2)).toHaveAttribute('aria-current', 'true');
  await swipe(8, -240);
  await expect(page.locator('[data-hub-magazine]')).toBeInViewport();
  await expect(page.locator('[data-hero-deck] > div').nth(2)).toHaveAttribute('aria-current', 'true');
});

test('the fan delays extra images on vertical scroll and keeps each dish readable on image failure', async ({ page }) => {
  await page.route('**/api/must-eat-image/**', route => route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const deck = page.locator('[data-hero-deck]');
  await expect.poll(() => deck.evaluateAll(hasHydratedNode)).toBe(true);
  const front = deck.locator('[aria-current=true]');
  const box = (await front.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2, y - 70, { steps: 4 });
  await page.mouse.up();
  await expect(deck.locator('img')).toHaveCount(3);
  const ids = new Set<string>();
  const cards = deck.locator(':scope > div');
  const count = await cards.count();
  const cta = page.locator('[data-hero-actions] a');
  const ctaBox = await cta.boundingBox();
  for (let i = 2; i < count + 2; i++) {
    const next = cards.nth(i % count);
    await front.locator('a').press('ArrowRight');
    await expect(next).toHaveAttribute('aria-current', 'true');
    expect(await front.boundingBox()).toEqual(box);
    expect(await cta.boundingBox()).toEqual(ctaBox);
    const href = (await front.locator('a').getAttribute('href'))!;
    ids.add(href);
    await expect(cta).toHaveAttribute('href', href);
  }
  expect(ids.size).toBe(count);
  await front.locator('a').press('ArrowLeft');
  await expect(cards.nth(0)).toHaveAttribute('aria-current', 'true');
  await front.locator('a').press('ArrowLeft');
  await expect(cards.last()).toHaveAttribute('aria-current', 'true');
  const heading = page.locator('[data-hero-actions] h2');
  await expect(heading).toBeVisible();
  const dish = (await heading.textContent())!;
  const fallback = front.locator('[data-dish]');
  await expect(fallback).toHaveAttribute('data-dish', dish);
  await expect(fallback).toBeVisible();
  expect(await fallback.evaluate(el => getComputedStyle(el, '::before').backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
});

test('Remy reacts to the last selection and resumes his expressions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const remy = page.locator('[data-hero-remy] [data-peek]');
  const frame = remy.locator('[data-frame]');
  const deck = page.locator('[data-hero-deck]');
  const front = deck.locator('[aria-current=true] a');
  await page.waitForFunction(() => !!document.querySelector('[data-hero-remy] [data-frame="smirk"]'));
  await front.press('ArrowRight');
  await front.press('ArrowRight');
  await expect(deck).not.toHaveAttribute('data-moving');
  await page.waitForFunction(() => !!document.querySelector('[data-hero-remy] [data-frame="pleased"]'));
  await page.waitForFunction(() => !!document.querySelector('[data-hero-remy] [data-frame="squint"]'));
  await front.press('ArrowLeft');
  await page.waitForFunction(() => !!document.querySelector('[data-hero-remy] [data-frame="wink"]'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await front.press('ArrowLeft');
  await expect(frame).toHaveCount(0);
  await expect(page).toHaveURL('/');
});

import { expect, test } from './test';
import AxeBuilder from '@axe-core/playwright';
import { resolve } from 'node:path';

test('a cold Must Eat tap shows the same card and heading while the detail loads', async ({ page }) => {
  await page.goto('/map?r=knoedelwirtschaft-sued');
  const mini = page.locator('[data-spot-cards] button').first();
  await expect(mini).toBeVisible();
  const src = await mini.locator('img').getAttribute('src');
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/**/*.js*', async route => {
    await gate;
    await route.continue();
  });
  const preview = page.locator('[data-card-preview]');
  const heading = preview.getByRole('heading');
  let top: number;
  try {
    await mini.click();
    const card = preview.getByRole('button', { name: 'Anmelden', exact: true });
    const thumbnail = card.locator('img').first();
    await expect(thumbnail).toHaveAttribute('src', src!);
    await expect(thumbnail).toBeInViewport({ ratio: .85 });
    await expect(preview.getByRole('button', { name: 'Zum Spot', exact: true })).toBeVisible();
    await expect(heading).toHaveText('Was bestellst du hier?');
    await page.evaluate(() => document.fonts.ready);
    top = (await heading.boundingBox())!.y;
    await card.click();
  } finally {
    release();
  }
  const live = page.locator('[data-detail-root=must-eat]');
  await expect(live).toBeVisible();
  await expect(preview).toHaveCount(0);
  await expect.poll(async () => Math.abs((await live.locator('h2').boundingBox())!.y - top)).toBeLessThan(3);
  await expect(page.locator('[data-login-panel]')).toBeVisible();
});

for (const english of [false, true]) {
  test(`Must Eat zoom preserves paging and opens no explainer by itself (${english ? 'EN' : 'DE'})`, async ({ page, isMobile }, info) => {
    await page.emulateMedia({ reducedMotion: english ? 'reduce' : 'no-preference' });
    // Public face-up example, then the next, covered card: the explainer
    // opens only from its button, never by itself.
    await page.goto(`${english ? '/en' : ''}/map?me=mustead-main-6`);
    const detail = page.locator('[data-detail-root="must-eat"]');
    const nextDetail = detail.getByRole('button', { name: new RegExp(`^${english ? 'Next Must Eat' : 'Nächstes Must Eat'}`) });
    if (isMobile && !english) {
      await expect(nextDetail).toBeHidden();
    } else {
      await expect(nextDetail.locator('svg')).toBeVisible();
      await expect(nextDetail.locator('img')).toHaveCount(0);
    }
    const opener = page.getByRole('button', { name: english ? 'Zoom card' : 'Karte vergrößern', exact: true });
    await opener.click();
    const closeName = english ? 'Close enlarged view' : 'Großansicht schließen';
    const close = page.getByRole('button', { name: closeName, exact: true });
    const zoom = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: closeName, exact: true }) });
    await expect(close).toBeVisible();
    await expect(async () => {
      const retry = zoom.getByRole('button', { name: english ? 'Try again' : 'Erneut versuchen', exact: true });
      if (await retry.isVisible()) await retry.click();
      const image = zoom.getByRole('img');
      await expect(image).toHaveCount(1, { timeout: 1000 });
      expect(await image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0, undefined, { timeout: 1000 })).toBe(true);
    }).toPass({ timeout: 20_000, intervals: [1000, 2000, 4000] });
    const a11y = await new AxeBuilder({ page }).include('[role="dialog"][aria-modal="true"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(a11y.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
    const next = zoom.getByRole('button', { name: english ? 'Next card' : 'Nächste Karte', exact: true });
    const under = zoom.locator('img[alt=""]').first();
    await expect(under).toBeHidden();
    if (isMobile) {
      await expect(next).toBeInViewport({ ratio: 1 });
      await expect(zoom.locator('[aria-live="polite"]')).toHaveCSS('font-size', '13px');
      const session = await page.context().newCDPSession(page);
      const { width, height } = page.viewportSize()!;
      const point = { x: width * .75, y: height * .5 };
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: point.x - 35 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(next).toBeVisible();
      await expect(under).toBeHidden();
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: width * .25 }] });
      if (!english) {
        await expect(under).toBeVisible();
        await expect(under).toHaveAttribute('src', /card-back/);
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await expect(next.locator('svg')).toBeVisible();
      await expect(next).toHaveText('');
      await next.click();
    }
    await expect(zoom).toHaveAttribute('aria-label', english ? 'Covered' : 'Verdeckt');
    await expect(zoom.getByRole('img')).toHaveAttribute('alt', english ? 'Covered' : 'Verdeckt');
    await expect(under).toBeHidden();
    await expect(page.getByRole('button', { name: english ? 'Skip' : 'Überspringen', exact: true })).toHaveCount(0);
    if (!isMobile) await expect(next).toBeFocused();
    await page.screenshot({ path: `/tmp/eat-this-must-eat-arrows/zoom-${info.project.name}-${english ? 'en' : 'de'}.png` });
    await close.click();
    await expect(close).toHaveCount(0);
    await expect(page.getByRole('button', { name: english ? 'Skip' : 'Überspringen', exact: true })).toHaveCount(0);
  });
}

test('Must Eat zoom recovers from an unavailable image service', async ({ page }) => {
  let healthy = false;
  await page.route('**/api/must-eat-image/mustead-main-6**', route => healthy
    ? route.fulfill({ path: resolve('public/pics/card-back-sm.webp'), contentType: 'image/webp' })
    : route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"asset unavailable"}' }));
  await page.goto('/map?me=mustead-main-6');
  await page.getByRole('button', { name: 'Karte vergrößern', exact: true }).click();
  const retry = page.getByRole('button', { name: 'Erneut versuchen', exact: true });
  await expect(retry).toBeVisible();
  healthy = true;
  await retry.click();
  await expect(retry).toHaveCount(0);
  const zoom = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Großansicht schließen', exact: true }) });
  await expect.poll(() => zoom.getByRole('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await zoom.getByRole('button', { name: 'Großansicht schließen', exact: true }).click();
  await expect(zoom).toHaveCount(0);
});

test('paging back in the detail shows the outgoing dish only once during the flight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/map?me=mustead-main-6');
  const stack = page.locator('[data-detail-hero] [role=group]');
  await stack.getByRole('button', { name: 'Karte vergrößern' }).click();
  const close = page.getByRole('button', { name: 'Großansicht schließen' });
  await close.click();
  await expect(close).toHaveCount(0);
  const during = await stack.evaluate(el => {
    const face = el.querySelector<HTMLImageElement>('button img')!.src;
    const pointer = (type: string, x: number) => {
      el.dispatchEvent(new PointerEvent(type, {
        pointerType: 'touch', isPrimary: true, clientX: x, clientY: 210, bubbles: true,
      }));
    };
    const copies = () => Array.from(el.querySelectorAll('img')).filter(img => img.src === face).length;
    pointer('pointerdown', 80);
    pointer('pointermove', 200);
    pointer('pointerup', 240);
    const leaving = !!el.querySelector('div[aria-hidden=true] img');
    const flight = copies();
    pointer('pointerdown', 240);
    pointer('pointermove', 205);
    const reverse = copies();
    pointer('pointercancel', 205);
    return { leaving, flight, reverse, cancelled: copies() };
  });
  expect(during).toEqual({ leaving: true, flight: 1, reverse: 1, cancelled: 1 });
  await expect(stack.locator('div[aria-hidden=true] img')).toHaveCount(0);
});

test('Must Eat zoom keeps its height while the next image loads', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const imagePath = resolve('public/pics/card-back-sm.webp');
  let releaseImage!: () => void;
  const gate = new Promise<void>(resolve => { releaseImage = resolve; });
  await page.route('**/api/must-eat-image/**', route => route.fulfill({ path: imagePath, contentType: 'image/webp' }));
  await page.route('**/pics/card-back.webp*', async route => {
    await gate;
    await route.fulfill({ path: imagePath, contentType: 'image/webp' });
  });
  try {
    await page.goto('/map?me=mustead-main-6', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Karte vergrößern', exact: true }).click();
    const zoom = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Großansicht schließen' }) });
    await expect.poll(() => zoom.getByRole('img').last().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await page.waitForTimeout(600); // Let the opening flight settle.
    const card = zoom.locator('[class*="_clip_"]:not([aria-hidden])');
    const before = await card.boundingBox();
    const counter = zoom.locator('[aria-live="polite"]');
    const firstNumber = await counter.innerText();
    const firstLabel = await zoom.getAttribute('aria-label');
    if (isMobile) {
      const session = await page.context().newCDPSession(page);
      const { width, height } = page.viewportSize()!;
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: width * .75, y: height * .5 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: width * .25, y: height * .5 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await zoom.getByRole('button', { name: 'Nächste Karte', exact: true }).click();
    }
    await expect(page).not.toHaveURL(/me=mustead-main-6(?:&|$)/);
    await expect.poll(async () => Math.abs((await card.boundingBox())!.x - before!.x)).toBeLessThan(2);
    await expect(counter).toHaveText(firstNumber);
    await expect(zoom).toHaveAttribute('aria-label', firstLabel!);
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - before!.y)).toBeLessThan(2);
    expect((await card.boundingBox())!.height).toBeCloseTo(before!.height, 0);
    releaseImage();
    await expect(zoom).toHaveAttribute('aria-label', 'Verdeckt');
    await expect(counter).not.toHaveText(firstNumber);
    await expect.poll(() => zoom.getByRole('img').last().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect.poll(() => zoom.getByRole('img').last().evaluate(img => img.parentElement!.style.transform)).toBe('none');
    await page.screenshot({ path: `/tmp/eat-this-zoom-stable-${isMobile ? 'mobile' : 'desktop'}.png` });
  } finally {
    releaseImage();
  }
});

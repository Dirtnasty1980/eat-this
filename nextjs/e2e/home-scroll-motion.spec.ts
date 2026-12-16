import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`Must Eats are visible without an entrance action (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const deck = page.locator('[data-hub-musteats] ul');
    await expect(deck).toBeVisible();
    await expect(deck).not.toHaveAttribute('inert');
    await expect(deck.locator('li')).toHaveCount(6);
    const firstLink = deck.locator('li').first().locator('a').first();
    await firstLink.focus();
    await expect(firstLink).toBeFocused();
  });
}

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

// Die Must Eats folgen direkt auf die Map-Einleitung, auf dem Telefon rund
// 1.200 px unter dem ersten Bildschirm. Dort holt der Browser ein `lazy`-Bild
// schon vorab; es darf nur nie mit Vorrang laden und das Startbild verdrängen.
test('card backs load lazily without priority on a narrow viewport', async ({ page }) => {
  const requests: string[] = [];
  const hydrationErrors: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('card-back.webp')) requests.push(request.url());
  });
  page.on('pageerror', (error) => hydrationErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydration|React error #418/i.test(message.text())) {
      hydrationErrors.push(message.text());
    }
  });
  // Match the mobile performance audit; large screens preload farther ahead.
  await page.setViewportSize({ width: 412, height: 823 });
  await page.goto('/');
  const deck = page.locator('[data-hub-musteats] ul');
  const back = deck.locator('[data-stack-photo="covered"] img');
  await expect(back.first()).toHaveAttribute('loading', 'lazy');
  await expect(back.first()).not.toHaveAttribute('fetchpriority', 'high');
  await deck.scrollIntoViewIfNeeded();
  await expect(back).toBeVisible();
  await expect
    .poll(() =>
      back.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)
    )
    .toBe(true);
  expect(requests).not.toHaveLength(0);
  expect(hydrationErrors).toEqual([]);
});

test('touch foil follows scroll in either direction and respects reduced motion', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch only');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const deck = page.locator('[data-hub-musteats] ul');
  const card = deck.locator('[data-stack-photo="open"]').first();
  await card.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => deck.evaluate(el => el.style.getPropertyValue('--deal-back-display'))).toBe('');
  const position = () => card.evaluate(el => parseFloat(getComputedStyle(el, '::after').backgroundPositionX));
  await expect.poll(position).toBeGreaterThan(25);
  expect(await card.evaluate(el => getComputedStyle(el, '::after').pointerEvents)).toBe('none');
  const before = await position();
  await page.evaluate(() => window.scrollBy({ top: 170, behavior: 'instant' }));
  await expect.poll(position).toBeLessThan(before - 8);
  await page.evaluate(() => window.scrollBy({ top: -170, behavior: 'instant' }));
  await expect.poll(position).toBeGreaterThan(before - 4);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => card.evaluate(el => getComputedStyle(el, '::after').content)).toBe('none');
});

test('only the lead magazine bends on scroll and closes on exit', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch only');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const section = page.locator('[data-hub-magazine]');
  const cover = section.locator('li[data-selected="true"] > a');
  const sheets = section.locator('[data-sheet]');
  await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(sheets).toHaveCount(1);
  const print = cover.locator('[data-print]');
  expect(await cover.getAttribute('href')).toContain(await print.getAttribute('data-print'));
  const turn = async () => Number(await cover.locator('[data-issue-preview]').getAttribute('data-turn'));
  await expect.poll(turn).toBeGreaterThan(.13);
  await page.evaluate(() => window.scrollBy({ top: innerHeight * .19, behavior: 'instant' }));
  await expect.poll(turn).toBeLessThan(.11);
  await page.evaluate(() => window.scrollBy({ top: innerHeight * .24, behavior: 'instant' }));
  await expect(sheets).toHaveCount(0);
  await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(sheets).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sheets).toHaveCount(0);
});

test('mobile header responds to slow swipes and ignores small reversals', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile header');
  await page.goto('/');
  const nav = page.locator('#navbar');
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

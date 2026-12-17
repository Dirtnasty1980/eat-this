import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`home artwork responds without blocking navigation (reduced ${reduced})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const photos: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/pics/home/dish-')) photos.push(request.url());
    });
    await page.goto('/');
    const hero = page.locator('[data-hero-card]').last();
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
    expect(photos).toEqual([]);

    const deck = page.locator('[data-hub-musteats] ul');
    const first = deck.locator('li').first();
    const card = first.locator('[data-stack-photo="open"]');
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => deck.evaluate(el => el.style.getPropertyValue('--deal-back-display'))).toBe('');
    if (!isMobile) {
      for (const face of [card, deck.locator('[data-stack-photo="covered"]').first()]) {
        const image = face.locator('img').first();
        await face.hover({ position: { x: 28, y: 30 } });
        if (reduced) await expect(image).toHaveCSS('transform', 'none');
        else {
          await expect(image).not.toHaveCSS('transform', 'none');
          await expect.poll(() => face.evaluate(el => Number(getComputedStyle(el, '::after').opacity))).toBeGreaterThan(.5);
        }
        await page.mouse.move(2, 2);
        await expect(image).toHaveCSS('transform', 'none');
      }
    }
    await first.locator('a').first().focus();
    await expect(deck.locator('[data-dish-toggle], img[src*="/pics/home/dish-"]')).toHaveCount(0);
    await expect(card).toBeVisible();
    expect(photos).toEqual([]);
    await first.locator('a').first().click();
    await expect(page).toHaveURL(/\/map\?me=/);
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

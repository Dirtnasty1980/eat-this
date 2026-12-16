import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`districts lift on intent only and preserve the map hit areas (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const area = page.locator('[data-hub-districts]');
    await area.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(area.locator('[data-raised]')).toHaveCount(0);
    const name = area.locator('[data-districts-large] a').nth(1);
    const path = area.locator('svg a path').nth(1);
    await name.focus();
    await expect(path).toHaveAttribute('data-active', 'true');
    const piece = area.locator('[data-raised]');
    expect(await piece.getAttribute('href')).toBe('#' + await path.getAttribute('id'));
    if (reduced) await expect(piece).toBeHidden();
    else {
      await expect(piece).toBeVisible();
      await expect.poll(async () => (await path.boundingBox())!.y - (await piece.boundingBox())!.y).toBeGreaterThan(5);
    }
    await name.blur();
    await expect(piece).toHaveCount(0);
    if (await page.evaluate(() => matchMedia('(hover:hover)').matches)) {
      await path.hover();
      await expect(name).toHaveAttribute('data-active', 'true');
      await expect(piece).toHaveCount(1);
      await page.mouse.move(1, 1);
      await expect(piece).toHaveCount(0);
    }
  });

  test(`Remy keeps his original glasses while reacting to each question (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const stage = page.locator('[data-hub-fragremy]');
    const figure = stage.locator('[data-expression]');
    await stage.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(() => figure.evaluate(el => getComputedStyle(el).transform)).toBe(reduced ? 'none' : 'matrix(1, 0, 0, 1, 0, 0)');
    const questions = stage.locator('[data-fragremy-chips] button');
    await expect(figure.locator('img').first()).toHaveAttribute('src', /buddy\/buddy\.webp/);
    for (const [i, expression] of ['open', 'neutral', 'laugh'].entries()) {
      await questions.nth(i).focus();
      await expect(figure).toHaveAttribute('data-expression', expression);
      await expect(figure.locator('svg')).toHaveCount(0);
    }
    await questions.last().blur();
    await expect(figure).toHaveAttribute('data-expression', 'neutral');
  });
}

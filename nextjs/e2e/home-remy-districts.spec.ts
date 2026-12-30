import { observeDistrictZoom } from './district-zoom';
import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`districts lift on intent only and preserve the map hit areas (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const area = page.locator('[data-hub-districts]');
    await area.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(area.locator('[data-raised]')).toHaveCount(0);
    const name = area.locator('[data-district-names] a').nth(1);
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

  for (const route of ['/', '/about']) {
    test(`Remy keeps his portrait while reacting to each question on ${route} (${reduced})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await page.goto(route);
      const stage = page.locator('[data-hub-fragremy]');
      const figure = stage.locator('[data-mood]');
      await figure.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(figure).toBeInViewport();
      await expect.poll(() => figure.evaluate(node => {
        const drawing = node.firstElementChild!;
        const head = drawing.querySelector('img')!.getBoundingClientRect();
        const body = drawing.getBoundingClientRect();
        const offset = (head.top - body.top) / body.height;
        const section = node.closest('section')!;
        const mobileHome = section.closest('[data-hub]') && matchMedia('(max-width: 599.98px) and (orientation: portrait)').matches;
        const baseline = mobileHome ? section.querySelector('form')!.getBoundingClientRect().top : section.getBoundingClientRect().bottom;
        return Math.abs(node.getBoundingClientRect().bottom - baseline) < 1
          && getComputedStyle(drawing, '::before').backgroundImage.includes('/buddy/remy.webp')
          && offset >= 0.019 && offset <= 0.121;
      })).toBe(true);
      const questions = stage.locator('[data-fragremy-chips] button');
      await expect(figure.locator('img').first()).toHaveAttribute('src', /buddy\/remy\.webp/);
      for (const [i, expression] of ['pizza', 'date', 'surprise'].entries()) {
        await questions.nth(i).focus();
        await expect(questions.nth(i)).toHaveCSS('border-radius', '2px');
        await expect(figure).toHaveAttribute('data-mood', expression);
        await expect(figure.locator('svg')).toHaveCount(0);
      }
      await questions.last().blur();
      await expect(figure).toHaveAttribute('data-mood', 'idle');
    });
  }
}

for (const { slug, last, prefix, reduced } of [
  { slug: 'kreuzberg', prefix: '', reduced: false },
  { slug: 'friedrichshain', last: true, prefix: '/en', reduced: false },
  { slug: 'wedding', prefix: '', reduced: true },
]) {
  test(`home district name travels to its heading without moving the map (${slug})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto(prefix || '/');
    const href = `${prefix}/bezirk/${slug}`;
    const area = page.locator('[data-hub-districts]');
    const link = area.locator(`[data-district-names] a[href="${href}"]`);
    const region = area.locator(`[data-districts-map] a[href="${href}"] path`);
    await area.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (isMobile && last) {
      await link.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(region).not.toBeInViewport();
    }
    await observeDistrictZoom(region);
    await page.evaluate(() => document.fonts.ready);
    // Die Startseite animiert die Liste beim Scrollen. Am Klick messen, nicht davor.
    await link.evaluate(el => {
      el.addEventListener('click', () => {
        const { x, y } = el.getBoundingClientRect();
        document.documentElement.dataset.nameStart = JSON.stringify({ x, y });
      }, { once: true });
    });
    if (isMobile) await link.tap();
    else if (last) await link.press('Enter');
    else await link.click();
    await expect(page).toHaveURL(href);
    await expect(page.locator(`[data-district-outline="${slug}"]`)).toBeVisible();
    const title = page.locator('#district-title');
    const origin = await title.evaluate(node => {
      const flight = node.getAnimations().find(animation => animation.id === 'district-name');
      if (!flight) return null;
      const frame = (flight.effect as KeyframeEffect).getKeyframes()[0];
      const matrix = new DOMMatrix(String(frame.transform));
      return { x: matrix.m41, y: matrix.m42 };
    });
    if (reduced) expect(origin).toBeNull();
    else {
      expect(origin).not.toBeNull();
      await expect.poll(() => title.evaluate(el => el.getAnimations().length)).toBe(0);
      const start = await page.evaluate(() => JSON.parse(document.documentElement.dataset.nameStart!));
      const end = (await title.boundingBox())!;
      expect(end.x + origin!.x).toBeCloseTo(start.x, 0);
      expect(end.y + origin!.y).toBeCloseTo(start.y, 0);
    }
    await expect(page.locator('html')).not.toHaveAttribute('data-zoom');
  });
}

test('home map still carries the district outline', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const path = page.locator('[data-districts-map] a[href="/bezirk/mitte"] path');
  await path.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const shared = await observeDistrictZoom(path);
  await page.evaluate(() => document.fonts.ready);
  if (isMobile) await path.tap();
  else await path.click();
  await expect(page).toHaveURL('/bezirk/mitte');
  await expect(page.locator('[data-district-outline="mitte"]')).toBeVisible();
  if (shared) await expect(page.locator('html')).toHaveAttribute('data-zoom', 'shared');
});

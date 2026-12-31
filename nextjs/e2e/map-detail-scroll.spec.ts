import { expect, test } from './test';

// The translated tablet sheet must keep its final content inside the viewport.
for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 768 }, { width: 820, height: 1180 }, { width: 1440, height: 1000 }]) {
  test(`restaurant detail reaches its final content at ${viewport.width}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'This test supplies its own viewport matrix.');
    await page.setViewportSize(viewport);
    await page.goto('/map?r=gazzo');
    const detail = page.getByRole('dialog', { name: 'Gazzo', exact: true });
    const lastSection = detail.locator('[data-detail-scroll] > section').last();
    await expect(lastSection.getByRole('button', { name: 'Anmelden', exact: true })).toBeAttached();
    await expect(lastSection.locator('h3')).toHaveCSS('text-align', 'center');
    await expect(lastSection.locator('p')).toHaveCSS('text-align', 'center');
    // On wide tablets the artwork sits beside the copy. The heading,
    // paragraph and action must all share the centre of the text column.
    const offset = await lastSection.evaluate(section => {
      const centre = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return (rect.left + rect.right) / 2;
      };
      const titleCentre = centre(section.querySelector('h3')!);
      return Math.max(...Array.from(section.querySelectorAll('p, button'), el => Math.abs(centre(el) - titleCentre)));
    });
    expect(offset).toBeLessThan(1);
    const tablet = viewport.width >= 768 && viewport.width < 1024;
    for (const lowerSheet of tablet ? [false, true] : [false]) {
      if (lowerSheet) {
        const handle = page.locator('[data-sheet-handle]');
        const box = (await handle.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2, viewport.height * .5, { steps: 15 });
        await page.mouse.up();
        await expect.poll(() => handle.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan(100);
      }
      await expect.poll(async () => {
        await detail.locator('[data-detail-scroll]').evaluate(el => { el.scrollTop = el.scrollHeight; });
        if (viewport.width < 768) await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        return lastSection.evaluate(el => {
          const rect = el.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= window.innerHeight + 1;
        });
      }).toBe(true);
      const button = lastSection.getByRole('button', { name: 'Anmelden', exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      await button.click({ trial: true });
    }
  });
}

test('restaurant bar follows desktop-to-phone viewport changes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test changes viewport across the breakpoint.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/map?r=engelbecken');
  const detail = page.locator('[data-detail-root="restaurant"]');
  await expect(detail).toBeVisible();
  const bar = page.locator('[data-restaurant-bar]');
  const back = bar.locator('[data-map-back]');
  const name = bar.getByText('Engelbecken', { exact: true });
  const heart = bar.locator('button[aria-pressed]');
  await expect(name).toBeHidden();
  await expect(heart).toBeInViewport({ ratio: 1 });
  await expect(back).toBeInViewport({ ratio: 1 });
  await detail.locator('[data-detail-hero]').evaluate(el => {
    el.closest('[data-detail-scroll]')!.scrollBy({ top: el.getBoundingClientRect().height, behavior: 'instant' });
  });
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(name).toBeInViewport({ ratio: 1 });
  const title = detail.locator('[data-detail-hero] h2');
  expect((await name.boundingBox())!.x).toBeCloseTo((await title.boundingBox())!.x, 0);
  await page.setViewportSize({ width: 390, height: 900 });
  await detail.locator('[data-pack-poster]').scrollIntoViewIfNeeded();
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(name).toBeInViewport({ ratio: 1 });
  await expect(heart).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await detail.locator('[data-pack-poster]').scrollIntoViewIfNeeded();
  await expect(back).toBeInViewport({ ratio: 1 });
  await detail.locator('[data-detail-scroll]').evaluate((scroll) => scroll.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(name).toBeHidden();
  await back.click();
  await expect(back).toBeHidden();
});

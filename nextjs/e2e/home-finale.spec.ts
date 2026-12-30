import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`Remy deals a public card on tap three and changes his pick on tap four (${reduced})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto(reduced ? '/en' : '/');
    const stage = page.locator('[data-hub-fragremy]');
    await stage.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    const face = stage.locator('[data-remy-tap]');
    const tap = () => isMobile ? face.tap() : face.click();
    const pick = stage.getByRole('link');
    await expect(face).toHaveAttribute('data-in-view', '');
    await expect(face.locator('[data-mood]')).toBeInViewport();
    await tap();
    await tap();
    await expect(pick).toHaveCount(0);
    await tap();
    await expect(pick).toHaveAttribute('href', reduced ? /^\/en\/map\?me=/ : /^\/map\?me=/);
    const first = await pick.getAttribute('href');
    await tap();
    await expect(pick).not.toHaveAttribute('href', first!);
    await expect(pick.locator('img')).toBeVisible();
    await expect(stage.locator('[data-fragremy-input]')).toBeEnabled();
  });
}

test('home footer centers the logo and Instagram between about and contact', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('#hub-footer');
  await footer.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  const logo = footer.getByRole('heading').locator('img');
  const social = footer.getByRole('link', { name: /Instagram/ });
  const about = footer.locator('a[href="/about"]');
  const contact = footer.locator('a[href="/contact"]');
  await expect(logo).toBeInViewport();
  await expect(social).toBeInViewport();
  expect((await logo.boundingBox())!.width).toBeLessThanOrEqual(460);
  const center = (el: Element) => {
    const rect = el.getBoundingClientRect();
    return rect.x + rect.width / 2;
  };
  const middle = await footer.evaluate(center);
  expect(await logo.evaluate(center)).toBeCloseTo(middle, 0);
  expect(await social.evaluate(center)).toBeCloseTo(middle, 0);
  expect(await about.evaluate(center)).toBeLessThan(middle);
  expect(await contact.evaluate(center)).toBeGreaterThan(middle);
  const size = await footer.locator('a[href="/impressum"]').evaluate(el => getComputedStyle(el).fontSize);
  await expect(about).toHaveCSS('font-size', size);
  await expect(contact).toHaveCSS('font-size', size);
});

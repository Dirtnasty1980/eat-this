import { expect, test } from './test';

test('English FAQ heading fits above its portrait', async ({ page, isMobile }) => {
  await page.goto('/en');
  const heading = page.locator('[data-hub-faq] h2');
  await expect(heading).toHaveText('Any questions?');
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 390] : [768, 1024, 1440, 1800]) {
    await page.setViewportSize({ width, height: 900 });
    const right = await heading.evaluate(el => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return text.getBoundingClientRect().right;
    });
    const frame = (await page.locator('[data-faq-portrait]').boundingBox())!;
    expect(right).toBeLessThanOrEqual(frame.x + frame.width + 1);
  }
});

for (const reduced of [false, true]) {
  test(`FAQ opens quietly and keeps keyboard focus visible (${reduced})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    await expect(page.locator('[data-hub-faq] details[open]')).toHaveCount(0);
    const portrait = page.locator('[data-faq-portrait]');
    const photo = portrait.locator('img');
    const move = async (position: 'start' | 'end') => {
      await portrait.evaluate((frame, block) => frame.scrollIntoView({ block, behavior: 'instant' }), position);
    };
    const displacement = () => photo.evaluate(el => {
      const matrix = getComputedStyle(el).transform;
      return matrix === 'none' ? 0 : new DOMMatrix(matrix).m42;
    });
    await move('end');
    if (reduced) await expect(photo).toHaveCSS('transform', 'none');
    else await expect.poll(displacement).toBeLessThan(0);
    await move('start');
    if (reduced) await expect(photo).toHaveCSS('transform', 'none');
    else await expect.poll(displacement).toBeGreaterThan(0);
    const questions = page.locator('[data-hub-faq] summary');
    if (!isMobile) {
      const frame = (await portrait.boundingBox())!;
      const last = (await questions.last().boundingBox())!;
      expect(Math.abs(frame.y + frame.height - last.y - last.height)).toBeLessThan(2);
    }
    const question = questions.nth(1);
    await question.scrollIntoViewIfNeeded();
    await expect(question).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
    if (isMobile) await question.tap(); else await question.click();
    await expect(question.locator('..')).toHaveAttribute('open', '');
    await expect(question).toHaveCSS('outline-style', 'none');
    await expect(question).toHaveCSS('box-shadow', 'none');
    if (isMobile) await question.tap(); else await question.click();
    await expect(question.locator('..')).not.toHaveAttribute('open', '');
    await question.focus();
    await page.keyboard.press('Tab');
    const keyboardQuestion = questions.nth(2);
    await expect(keyboardQuestion).toBeFocused();
    await expect(keyboardQuestion).not.toHaveCSS('box-shadow', 'none');
    await page.keyboard.press('Enter');
    await expect(keyboardQuestion.locator('..')).toHaveAttribute('open', '');
  });
}

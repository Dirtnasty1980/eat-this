import { expect, test } from './test';

for (const [path, title] of [['/', 'Noch Fragen?'], ['/en', 'Any questions?']]) {
  test(`FAQ portrait sits beside the phone heading and below the desktop heading on ${path}`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const heading = page.locator('[data-hub-faq] h2');
    const portrait = page.locator('[data-faq-portrait]');
    await expect(heading).toHaveText(title);
    await page.evaluate(() => document.fonts.ready);
    for (const width of isMobile ? [320, 390] : [768, 1024, 1440, 1800]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => heading.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        const frame = document.querySelector('[data-faq-portrait]')!.getBoundingClientRect();
        return innerWidth < 768
          ? text.right <= frame.left && text.bottom > frame.top && text.top < frame.bottom
          : text.right <= el.parentElement!.getBoundingClientRect().right + 1 && text.bottom <= frame.top;
      })).toBe(true);
      await expect(portrait).toHaveCSS('rotate', isMobile ? '5deg' : '4deg');
    }
  });
}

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
      const later = questions.nth(7);
      const offset = () => later.evaluate(q =>
        q.getBoundingClientRect().top - q.closest('[data-hub-faq]')!.getBoundingClientRect().top
      );
      const before = await offset();
      await later.click();
      const answer = later.locator('..').locator('p');
      await expect(answer).toBeVisible();
      await expect.poll(() => answer.evaluate(p => p.parentElement!.getBoundingClientRect().bottom >= p.getBoundingClientRect().bottom - 1)).toBe(true);
      expect(Math.abs(await offset() - before)).toBeLessThan(1);
      await later.click();
      await expect(answer).toBeHidden();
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

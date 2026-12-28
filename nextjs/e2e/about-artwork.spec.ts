import { expect, test } from './test';

for (const locale of ['de', 'en']) {
  const de = locale === 'de';
  const prefix = de ? '' : '/en';
  for (const reduced of [false, true]) {
    test(`About portrait and Must Eats demo (${locale}, reduced ${reduced})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await page.goto(`${prefix}/about`);
      const main = page.locator('#staticPageAbout');
      await expect(main.locator('image[href*="/pics/paper/"], img[src*="/pics/paper/"]')).toHaveCount(1);
      await expect(main).toHaveCSS('background-image', 'none');
      const heading = main.getByRole('heading', { level: 1 });
      await expect(heading).toHaveAccessibleName(de ? 'Über mich' : 'About me');
      const dot = await heading.locator('span').evaluate(el => getComputedStyle(el, '::after').borderRadius);
      expect(dot).toBe('50%');
      const portrait = main.getByRole('img', { name: de ? /Gründer/ : /founder/ });
      await expect(portrait).toBeVisible();
      const bounds = await portrait.boundingBox();
      expect(bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(bounds!.height / bounds!.width).toBeCloseTo(1228 / 1040, 1);
      const toggle = main.getByRole('button', { name: de ? /Porträtanimation/ : /portrait animation/ });
      const states = () =>
        portrait.evaluate((el) =>
          [...el.querySelectorAll('g')].map((joint) => getComputedStyle(joint).animationPlayState)
        );
      if (reduced) {
        await expect(toggle).toHaveCount(0);
        expect(await portrait.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      } else {
        await expect.poll(states).toContain('running');
        await expect
          .poll(() =>
            portrait.evaluate((el) =>
              ['face', 'jacket', 'loafer'].every((part) => {
                const joint = el.querySelector('use[clip-path*="-' + part + ')"]')?.parentElement;
                if (!joint) return false;
                const style = getComputedStyle(joint);
                return (
                  style.animationIterationCount === 'infinite' &&
                  style.transform !== 'none' &&
                  !new DOMMatrixReadOnly(style.transform).isIdentity
                );
              })
            )
          )
          .toBe(true);
        await toggle.click();
        await expect(toggle).toHaveAccessibleName(de ? /fortsetzen/ : /Resume/);
        await expect.poll(states).not.toContain('running');
        await toggle.press('Enter');
        await expect.poll(states).toContain('running');
      }

      const video = main.locator('video');
      await expect(video).not.toHaveAttribute('src');
      await video.scrollIntoViewIfNeeded();
      if (!reduced) await expect.poll(states).not.toContain('running');
      await expect(main.locator('video + img')).toHaveAttribute(
        'src',
        `/pics/home-map/map-demo-kitten-deli-bar-basta-${locale}.webp`
      );
      if (reduced) {
        await expect(video).not.toHaveAttribute('src');
        await main.getByRole('button', { name: de ? 'Video abspielen' : 'Play video' }).click();
      }
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
      await main.getByRole('button', { name: de ? 'Video pausieren' : 'Pause video' }).click();
      await expect(video).toHaveJSProperty('paused', true);
      await expect(
        main.getByRole('link', { name: de ? 'Map öffnen' : 'Explore the map', exact: true })
      ).toHaveCount(0);
      const cards = main.getByRole('group', { name: 'Must Eats' });
      await expect(main.locator('section').filter({ has: cards }).locator('video')).toHaveCount(0);
      await expect(cards.getByRole('button')).toHaveCount(4);
      const card = cards.getByRole('button').first();
      await card.scrollIntoViewIfNeeded();
      await expect
        .poll(() => card.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
      await card.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(main.locator('a[href^="mailto:"]')).toBeVisible();
      await expect(main.locator('[data-hub-fragremy]')).toBeVisible();
      const closing = main.locator('div:has(> section a[href^="mailto:"])');
      await expect(closing).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(closing).toHaveCSS('background-image', 'none');
      const footer = main.getByRole('contentinfo');
      await expect(footer.locator('[data-paper-photo]')).toHaveCount(1);
      await footer.getByRole('button', { name: de ? 'Dunkel' : 'Dark', exact: true }).click();
      await expect(closing).toHaveCSS('background-color', 'rgb(21, 18, 14)');
      await expect(closing).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect(footer).toHaveCSS('background-color', 'rgb(0, 0, 0)');
      await expect(footer.locator('[data-paper-photo]')).toHaveCSS('filter', /invert\(1\)/);
      await expect(footer.locator('h2 img')).toHaveCSS('filter', 'invert(1)');
    });
  }
}

test('About keeps the whole portrait beside the introduction on short desktops', async ({ page }) => {
  for (const prefix of ['', '/en']) {
    await page.goto(`${prefix}/about`);
    const hero = page.locator('#staticPageAbout > header');
    const intro = hero.locator('p').first();
    const portrait = hero.getByRole('img');
    await intro.waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const viewport of [{ width: 1280, height: 600 }, { width: 1536, height: 720 }]) {
      await page.setViewportSize(viewport);
      await expect(portrait).toBeInViewport({ ratio: 0.999 });
      await expect(intro).toBeInViewport({ ratio: 1 });
      const text = (await intro.boundingBox())!;
      const image = (await portrait.boundingBox())!;
      expect(text.x + text.width).toBeLessThan(image.x);
      expect(text.y + text.height).toBeLessThan(image.y + image.height);
    }
  }
});

test('About keeps the story in one reading column beside the map demo', async ({ page }) => {
  await page.goto('/about');
  const story = page.locator('#staticPageAbout > blockquote + div');
  await story.locator('video').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1024, 360]) {
    await page.setViewportSize({ width, height: 780 });
    const text = await story.locator('h2, p, blockquote').evaluateAll(nodes =>
      nodes.map(node => {
        const { left, right } = node.getBoundingClientRect();
        return { left, right };
      })
    );
    expect(text.length).toBeGreaterThan(3);
    const video = (await story.locator('video').boundingBox())!;
    for (const line of text) {
      expect(line.left).toBeCloseTo(text[0].left, 0);
      if (width >= 900) expect(line.right).toBeLessThan(video.x);
    }
    if (width < 900) {
      const idea = (await story.locator('blockquote').boundingBox())!;
      const selection = (await story.locator('h2').last().boundingBox())!;
      expect(idea.y + idea.height).toBeLessThan(video.y);
      expect(video.y + video.height).toBeLessThan(selection.y);
    }
  }
});

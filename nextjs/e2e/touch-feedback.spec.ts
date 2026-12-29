import { hasHydratedNode } from './hydration';
import { expect, test, type Locator } from './test';

function nativeTapHighlights(controls: Locator) {
  return controls.evaluateAll(elements => elements
    // Only rendered controls can produce a visible tap highlight.
    .filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible')
    .filter(element => getComputedStyle(element).getPropertyValue('-webkit-tap-highlight-color') !== 'rgba(0, 0, 0, 0)')
    .map(element => ({
      tag: element.tagName,
      label: element.getAttribute('aria-label'),
      text: element.textContent?.slice(0, 60),
      highlight: getComputedStyle(element).getPropertyValue('-webkit-tap-highlight-color'),
    })));
}

for (const route of ['/bezirk/steglitz', '/kategorie/pizza']) {
  test(`favorite name stays above the photo during a press: ${route}`, async ({ page }) => {
    await page.goto(route);
    const card = page.locator('[data-spot-variant="featured"]').filter({
      has: page.locator('[data-spot-photo] img'),
    }).first();
    const photo = card.locator('[data-spot-photo]');
    await page.evaluate(() => document.fonts.ready);
    await card.scrollIntoViewIfNeeded();
    const box = (await photo.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

    // Compare only the part of the first line that overlaps the photo.
    const clip = await card.locator('h3 a').evaluate((link, bottom) => {
      const { x, y, width } = link.getClientRects()[0];
      return { x: x + 3, y: y + 3, width: width - 6, height: bottom - y - 6 };
    }, box.y + box.height);
    expect(clip.height).toBeGreaterThan(0);
    const before = await page.screenshot({ clip, animations: 'disabled' });
    await page.mouse.down();
    try {
      await expect(photo).toHaveCSS('opacity', '0.85');
      const pressed = await page.screenshot({ clip, animations: 'disabled' });
      expect(pressed.equals(before)).toBe(true);
    } finally {
      await page.mouse.move(0, 0);
      await page.mouse.up();
    }
  });
}

test('map list photos stay opaque when a swipe starts', async ({ page }) => {
  await page.goto('/map');
  // Offene Spots stehen oben, nachts oft welche ohne Foto.
  const card = page.locator('[data-list-row] [role="button"]').filter({ has: page.locator('img') }).first();
  await card.scrollIntoViewIfNeeded();
  const photo = card.locator('img').first();
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    await page.emulateMedia({ reducedMotion });
    // Inspect the first painted state synchronously: a later document scroll
    // clears feedback and must not hide an initial dimming regression.
    await expect.poll(() => photo.evaluate(element => {
      const card = element.closest('[role="button"]')!;
      const init = { bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientY: 300 };
      element.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: 250 }));
      const pressed = card.hasAttribute('data-et-pressed');
      const during = getComputedStyle(card).opacity;
      element.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: 220 }));
      return { pressed, during, released: !card.hasAttribute('data-et-pressed'), after: getComputedStyle(card).opacity };
    })).toEqual({ pressed: true, during: '1', released: true, after: '1' });
  }
});

for (const route of ['/', '/en/news', '/news/gazzo-pizza-neukoelln', '/map?r=gazzo', '/must-eats', '/packs', '/kategorie/pizza', '/bezirk/neukoelln', '/about', '/contact']) {
  test(`controls use app touch feedback: ${route}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.locator('main')).toBeVisible();
    const controls = page.locator('a[href], button, summary, input, select, textarea, [role="button"]');
    expect(await controls.count()).toBeGreaterThan(0);
    expect(await nativeTapHighlights(controls)).toEqual([]);
  });
}

for (const route of ['/bezirk/neukoelln', '/bezirk/schoeneberg', '/kategorie/sweets', '/kategorie/pizza', '/en/bezirk/neukoelln', '/en/kategorie/pizza']) {
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test(`spot photos visibly confirm a press: ${route} (${reducedMotion})`, async ({ page, isMobile }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto(route);
      const cards = page.locator('[data-spot-card]:has([data-spot-photo] img)');
      for (const [index, theme] of [[0, 'light'], [await cards.count() - 1, 'dark']] as const) {
        await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
        const card = cards.nth(index);
        const photo = card.locator('[data-spot-photo]');
        const link = card.locator('h3 a');
        await photo.scrollIntoViewIfNeeded();
        const restingOpacity = await photo.evaluate(element => getComputedStyle(element).opacity);
        // The transparent link surface covers the photo. Inspect the painted
        // photo itself, not just the link text, before allowing navigation.
        await link.evaluate(element => {
          element.addEventListener('pointerdown', () => {
            const photo = element.closest('[data-spot-card]')!.querySelector('[data-spot-photo]')!;
            element.setAttribute('data-test-photo-opacity', getComputedStyle(photo).opacity);
          }, { once: true });
          element.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            element.setAttribute('data-test-photo-click', 'true');
          }, { capture: true, once: true });
        });
        const box = (await photo.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (isMobile) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y);
        await expect(link).toHaveAttribute('data-test-photo-click', 'true');
        const pressedOpacity = await link.getAttribute('data-test-photo-opacity');
        expect(pressedOpacity).not.toBeNull();
        expect(Number(pressedOpacity)).toBeLessThan(Number(restingOpacity) - 0.1);
        await expect(photo).toHaveCSS('opacity', restingOpacity);
        await expect(link).not.toHaveAttribute('data-et-pressed');
      }
      const card = cards.last();
      const href = (await card.locator('h3 a').getAttribute('href'))!;
      const box = (await card.locator('[data-spot-photo]').boundingBox())!;
      if (isMobile) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await expect(page.locator('[data-spot-hero]')).toBeVisible();
    });
  }
}

for (const { route, location, selector } of [
  { route: '/', location: 'home feature', selector: '[data-hub-magazine] [data-home-issue]' },
  { route: '/news', location: 'current issue', selector: '[data-current-issue]' },
  { route: '/en/news', location: 'current issue', selector: '[data-current-issue]' },
  { route: '/news', location: 'archive', selector: 'section[aria-labelledby="news-archive"] a' },
]) {
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test(`magazine press stays opaque over the other issues: ${route} ${location} (${reducedMotion})`, async ({ page, isMobile }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto(route);
      const link = page.locator(selector).first();
      if (route === '/') {
        await link.focus();
      }
      const cover = link.locator('[data-magazine-cover]');
      const href = (await link.getAttribute('href'))!;
      for (const theme of ['light', 'dark']) {
        await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
        await link.scrollIntoViewIfNeeded();
        const restingFilter = await cover.evaluate(element => getComputedStyle(element).filter);
        const restingTransition = await cover.evaluate(element => getComputedStyle(element).transitionProperty);
        await link.evaluate(element => {
          element.addEventListener('pointerdown', () => {
            element.setAttribute('data-test-press-opacity', getComputedStyle(element).opacity);
            const cover = element.querySelector('[data-magazine-cover]')!;
            element.setAttribute('data-test-press-filter', getComputedStyle(cover).filter);
            element.setAttribute('data-test-press-transition', getComputedStyle(cover).transitionProperty);
          }, { once: true });
          element.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
          }, { capture: true, once: true });
        });
        if (isMobile) await link.tap();
        else await link.click();
        // Transparency reveals the previous cover's title through this one.
        expect(await link.getAttribute('data-test-press-opacity')).toBe('1');
        expect(await link.getAttribute('data-test-press-filter')).toBe('brightness(0.85)');
        if (reducedMotion === 'no-preference') {
          expect(await link.getAttribute('data-test-press-transition')).toBe(restingTransition);
        }
        await expect(cover).toHaveCSS('filter', restingFilter);
        await expect(link).not.toHaveAttribute('data-et-pressed');
      }
      if (isMobile) await link.tap();
      else await link.click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await expect(page.locator('[data-page="news-article"] h1')).toBeVisible();
      await expect(page.locator('[class*="MagazineOpen_overlay"]')).toHaveCount(0);
    });
  }
}

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`touch is frame-free and keyboard focus stays visible (${reducedMotion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/news');
    const menuButton = page.getByRole('button', { name: 'Menü', exact: true });
    if (isMobile) await menuButton.tap();
    else await menuButton.click();
    const menu = page.getByRole('dialog', { name: 'Navigation', exact: true });
    const dark = menu.getByRole('button', { name: 'Dunkel', exact: true });
    if (isMobile) await dark.tap();
    else await dark.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(dark).not.toHaveCSS('outline-style', 'solid');
    await expect(dark).toHaveCSS('box-shadow', 'none');

    // Tab switches input modality; a touch device can still have a keyboard.
    await page.keyboard.press('Tab');
    await dark.focus();
    await expect(dark).toHaveCSS('outline-style', 'solid');
    await expect(dark).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Tab');
    await menu.getByRole('button', { name: 'Hell', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  });
}

test('map menu hover only responds to a mouse', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/map');
  const menuButton = page.locator('.et-btn-map-control');
  await expect(menuButton).toBeVisible();
  const restingFilter = await menuButton.evaluate(element => getComputedStyle(element).filter);
  if (isMobile) await menuButton.tap();
  else {
    await menuButton.hover();
    await expect(menuButton).not.toHaveCSS('filter', restingFilter);
    await menuButton.click();
  }
  const menu = page.getByRole('dialog', { name: 'Navigation', exact: true });
  await expect(menu).toBeVisible();
  if (isMobile) await expect(menuButton).toHaveCSS('filter', restingFilter);
  await menu.getByRole('button', { name: 'Schließen', exact: true }).click();
  await expect(menu).toBeHidden();
});

test('article link separates touch, mouse hover and keyboard focus', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/news/essen-trinken-schoeneberg');
  const link = page.locator('.et-district-map a[href="/bezirk/schoeneberg"]');
  await expect(link).toBeVisible();
  if (isMobile) {
    // Stay on this page to inspect the synthetic hover left behind by a tap.
    await link.evaluate(element => element.addEventListener('click', event => event.preventDefault(), { once: true }));
    await link.tap();
    await expect(link).toHaveCSS('outline-style', 'none');
  } else {
    const color = await link.evaluate(node => getComputedStyle(node).color);
    await link.hover();
    await expect(link).not.toHaveCSS('color', color);
    await page.mouse.move(0, 0);
    await expect(link).toHaveCSS('outline-style', 'none');
  }
  await page.keyboard.press('Tab');
  await link.focus();
  await expect(link).toHaveCSS('outline-style', 'solid');
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`footer links and preferences visibly respond to touch (${reducedMotion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/about');
    const footer = page.locator('[data-site-footer]');
    for (const theme of ['light', 'dark']) {
      await footer.getByRole('button', { name: theme === 'dark' ? 'Dunkel' : 'Hell', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const dark = theme === 'dark';
      await expect(footer).toHaveCSS('background-color', dark ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
      await expect(footer.getByRole('link', { name: 'Kontakt', exact: true })).toHaveCSS(
        'color', dark ? 'rgb(255, 255, 255)' : 'rgb(21, 18, 14)'
      );
      for (const control of [
        footer.getByRole('link', { name: 'Kontakt', exact: true }),
        footer.getByRole('button', { name: 'EN — English', exact: true }),
        footer.getByRole('button', { name: 'Dunkel', exact: true }),
      ]) {
        await control.scrollIntoViewIfNeeded();
        if (!isMobile) await page.mouse.move(0, 0);
        // Theme and hover transitions must finish before recording the resting color.
        await control.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
        const restingColor = await control.evaluate(element => getComputedStyle(element).color);
        const restingBackground = await control.evaluate(element => getComputedStyle(element).backgroundColor);
        await control.evaluate(element => element.addEventListener('click', event => {
          event.preventDefault();
          event.stopImmediatePropagation();
          element.setAttribute('data-test-press-color', getComputedStyle(element).color);
          element.setAttribute('data-test-press-opacity', getComputedStyle(element).opacity);
          element.setAttribute('data-test-press-background', getComputedStyle(element).backgroundColor);
        }, { capture: true, once: true }));
        let pressedColor: string | null;
        let pressedOpacity: string | null;
        let pressedBackground: string | null;
        let beforePressBackground = restingBackground;
        let beforePressColor = restingColor;
        if (isMobile) {
          await control.tap();
          pressedColor = await control.getAttribute('data-test-press-color');
          pressedOpacity = await control.getAttribute('data-test-press-opacity');
          pressedBackground = await control.getAttribute('data-test-press-background');
        } else {
          await control.hover();
          await control.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
          beforePressColor = await control.evaluate(element => getComputedStyle(element).color);
          beforePressBackground = await control.evaluate(element => getComputedStyle(element).backgroundColor);
          await page.mouse.down();
          pressedColor = await control.evaluate(element => getComputedStyle(element).color);
          pressedOpacity = await control.evaluate(element => getComputedStyle(element).opacity);
          pressedBackground = await control.evaluate(element => getComputedStyle(element).backgroundColor);
          await page.mouse.up();
          await page.mouse.move(0, 0);
        }
        expect(pressedColor).not.toBeNull();
        expect(pressedColor !== restingColor || pressedBackground !== restingBackground).toBe(true);
        expect(pressedColor !== beforePressColor || pressedBackground !== beforePressBackground).toBe(true);
        expect(pressedOpacity).toBe('1');
        await expect(control).toHaveCSS('color', restingColor);
        await expect(control).toHaveCSS('opacity', '1');
      }
    }
  });

  test(`press feedback is visible and clears after release (${reducedMotion})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/news');
    const controls = [
      page.getByRole('button', { name: 'Menü', exact: true }),
      page.locator('main .et-btn').first(),
    ];
    for (const control of controls) {
      await control.scrollIntoViewIfNeeded();
      const restingOpacity = await control.evaluate(element => getComputedStyle(element).opacity);
      await control.evaluate(element => element.addEventListener('click', event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        element.setAttribute('data-test-press-opacity', getComputedStyle(element).opacity);
      }, { capture: true, once: true }));
      let pressedOpacity: string | null;
      if (isMobile) {
        await control.tap();
        pressedOpacity = await control.getAttribute('data-test-press-opacity');
      } else {
        await control.hover();
        await page.mouse.down();
        pressedOpacity = await control.evaluate(element => getComputedStyle(element).opacity);
        await page.mouse.up();
        await page.mouse.move(0, 0);
      }
      expect(pressedOpacity).not.toBeNull();
      expect(Number(pressedOpacity)).toBeLessThan(Number(restingOpacity) - 0.1);
      await expect(control).toHaveCSS('opacity', restingOpacity);
    }
  });
}

for (const { route, selector } of [
  { route: '/', selector: '[data-hero-card][aria-current="true"]' },
  { route: '/news/essen-trinken-schoeneberg', selector: 'a:has([data-article-card-state])' },
]) {
  test(`must-eat press stays opaque and moves: ${route}`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(route);
    const card = page.locator(selector).first();
    if (route === '/') await expect.poll(() => card.evaluateAll(hasHydratedNode)).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await card.evaluate(element => {
      element.addEventListener('pointerdown', () => {
        element.setAttribute('data-test-pressed-opacity', getComputedStyle(element).opacity);
        element.setAttribute('data-test-pressed-scale', getComputedStyle(element).scale);
      }, { once: true });
      element.addEventListener('click', event => {
        event.preventDefault();
        event.stopImmediatePropagation();
      }, { once: true, capture: true });
    });
    if (isMobile) await card.tap();
    else await card.click();
    await expect(card).toHaveAttribute('data-test-pressed-opacity', '1');
    expect(Number(await card.getAttribute('data-test-pressed-scale'))).toBeLessThan(1);
    await expect(card).toHaveCSS('opacity', '1');
  });
}

import { expect, test } from './test';

// Die Vorschau existiert ausschließlich auf dem lokalen Entwicklungsserver.
test.skip(process.env.E2E_ONBOARDING_PREVIEW !== '1', 'Nur für die lokale Onboarding-Vorschau');

for (const reduced of [false, true]) {
  test(
    'Starter Pack bis zum Deck ' + (reduced ? 'mit reduzierter Bewegung' : 'mit Animation'),
    async ({ page }, info) => {
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      const shot = async (name: string) =>
        page.screenshot({
          path: '/tmp/et-ob-' + info.project.name + '-' + name + '.png',
          scale: 'css',
        });
      if (reduced) await page.setViewportSize({ width: 667, height: 375 });
      await page.goto('/onboarding-preview' + (reduced ? '?theme=dark' : ''), {
        waitUntil: 'domcontentloaded',
      });
      if (!reduced) {
        await page.getByRole('textbox').fill('mika@example.com');
        await button('Anmeldelink senden').click();
        await button('Demo-Mail öffnen').click();
        await page
          .frameLocator('iframe[title="Demo-Mail"]')
          .locator('a[href="#confirm"]')
          .first()
          .click();
        await button('Anmeldung bestätigen').click();
      } else {
        await button('Mit Google anmelden').click();
      }
      await page.getByRole('textbox').fill('Mika');
      await expect(page.getByRole('textbox')).toHaveCSS('outline-style', 'none');
      await expect(page.getByRole('textbox')).toHaveCSS('text-align', 'left');
      await page.getByRole('radio').last().click();
      await expect(page.getByRole('radio').last()).toHaveAttribute('aria-checked', 'true');
      await expect(button('Zum Starter Pack')).toBeInViewport({ ratio: 1 });
      await shot(reduced ? 'wide-profile' : 'profile');
      await button('Zum Starter Pack').click();
      const pack = page.locator('[data-starter-wrapper]');
      await expect(pack).toBeVisible();
      await expect(button('Pack öffnen')).toBeInViewport({ ratio: 1 });
      await pack.click();
      const fan = page.locator('[data-reward-fan]');
      await expect(fan).toBeVisible();
      const animationCount = await fan.evaluate((el) => el.getAnimations({ subtree: true }).length);
      if (reduced) expect(animationCount).toBe(0);
      else expect(animationCount).toBeGreaterThan(0);
      await fan.evaluate((el) =>
        Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => true)
      );
      await expect(button('Mein Deck')).toBeInViewport({ ratio: 1 });
      await shot(reduced ? 'wide-fan' : 'fan');
      const before = await button('Vergrößern').locator('img').getAttribute('src');
      await button('Vergrößern').focus();
      await page.keyboard.press('ArrowRight');
      await expect(button('Vergrößern').locator('img')).not.toHaveAttribute('src', before!);
      await expect(page.getByText(/\d+ von \d+/)).toHaveCount(0);
      await expect(button('Vergrößern')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(button('Verkleinern')).toBeVisible();
      await page.keyboard.press('Escape');
      const chosen = await button('Vergrößern').locator('img').getAttribute('src');
      await button('Mein Deck').click();
      if (reduced) await expect(page.locator('[data-cover-flight]')).toHaveCount(0);
      await expect(page.locator('[data-album-fan]').first()).toBeVisible();
      await expect(page.locator('[data-cover-position="front"]')).toHaveAttribute('src', chosen!);
      await expect(page.locator('[data-cover-flight]')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Mika Eats', exact: true })).toBeVisible();
      await button('Alle Screens').click();
      await button('Abgelaufener Link').click();
      await button('Zur Anmeldung').click();
      await expect(button('Anmeldelink senden')).toBeVisible();
      expect(errors).toEqual([]);
    }
  );
}

test('Anmeldung A und B, Mail und vollständige Packöffnung', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  const size = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  await page.setViewportSize(size);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const shot = async (name: string) =>
    page.screenshot({
      path: '/tmp/et-review-' + info.project.name + '-' + name + '.png',
      scale: 'css',
    });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/onboarding-preview?variant=a', { waitUntil: 'domcontentloaded' });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Dein Starter Pack.');
  await dialog
    .locator('img')
    .evaluateAll((imgs) => Promise.all(imgs.map((el) => (el as HTMLImageElement).decode())));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await shot('A');
  await button('Schließen').click();
  await button('Anmeldung B').click();
  await expect(dialog).toHaveAccessibleName('Dein erstes Pack.');
  await expect(dialog).toHaveCSS('background-color', 'rgb(207, 63, 47)');
  await expect(dialog).not.toContainText('20 Must‑Eat‑Karten');
  await expect(dialog.getByRole('img', { name: '20 Must‑Eat‑Karten' })).toBeVisible();
  const peeks = dialog.locator('figure img[src*="must-eat-"]');
  await expect(peeks).toHaveCount(2);
  await expect(peeks.first()).toBeVisible();
  await expect(peeks.last()).toBeVisible();
  await expect(dialog).not.toContainText(/bis zu|ohne passwort/i);
  await expect(dialog).toBeFocused();
  await expect(dialog.locator('h2')).toHaveCSS('text-align', 'center');
  await expect(dialog.getByRole('textbox')).toHaveCSS('text-align', 'left');
  await dialog
    .locator('img')
    .evaluateAll((imgs) => Promise.all(imgs.map((el) => (el as HTMLImageElement).decode())));
  await expect(
    peeks.evaluateAll((images) => images.map((image) => image.getAnimations().length))
  ).resolves.toEqual([1, 1]);
  const motion = await dialog.evaluate(async (el) => {
    const animations = el.getAnimations({ subtree: true });
    await Promise.all(animations.map((a) => a.finished));
    return animations.length;
  });
  expect(motion).toBeGreaterThan(0);
  const caption = dialog.getByText('Melde dich an und starte deine Sammlung.', { exact: true });
  await expect(caption).toHaveCSS('text-align', 'center');
  const label = (await caption.boundingBox())!;
  const packArt = (await dialog.getByRole('img', { name: '20 Must‑Eat‑Karten' }).boundingBox())!;
  expect(label.y).toBeGreaterThan(packArt.y + packArt.height);
  expect(Math.abs(label.x + label.width / 2 - packArt.x - packArt.width / 2)).toBeLessThan(2);
  const heading = (await dialog.locator('h2').boundingBox())!;
  const field = (await dialog.getByRole('textbox').boundingBox())!;
  expect(heading.y + heading.height).toBeLessThan(packArt.y);
  expect(label.y + label.height).toBeLessThan(field.y);
  for (const rect of [heading, packArt, label, field]) {
    expect(Math.abs(rect.x + rect.width / 2 - size.width / 2)).toBeLessThan(2);
  }
  await shot('B');
  await page.keyboard.press('Tab');
  await expect(button('Schließen')).toBeFocused();
  await page.getByRole('textbox').fill('mika@example.com');
  await button('Anmeldelink senden').click();
  await expect(button('Demo-Mail öffnen')).toBeVisible();
  await expect(caption).toHaveCount(0);
  await shot('sent');
  await button('Demo-Mail öffnen').click();
  const mail = page.frameLocator('iframe[title="Demo-Mail"]');
  await mail.locator('img').first().waitFor({ state: 'attached' });
  await mail
    .locator('img')
    .evaluateAll((imgs) => Promise.all(imgs.map((el) => (el as HTMLImageElement).decode())));
  await shot('mail');
  await mail.locator('a[href="#confirm"]').first().click();
  await expect(button('Anmeldung bestätigen')).toBeVisible();
  const settle = () =>
    dialog.evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => true)
    );
  await settle();
  await shot('confirm');
  await button('Anmeldung bestätigen').click();
  await page.getByRole('textbox').fill('Mika');
  await settle();
  await shot('identity');
  await button('Zum Starter Pack').click();
  await page
    .locator('[data-starter-wrapper] img')
    .evaluate((img: HTMLImageElement) => img.decode());
  await settle();
  await shot('pack');
  const fan = page.locator('[data-reward-fan]');
  const total = await fan.locator('button').count();
  await fan
    .locator('img')
    .evaluateAll((imgs) => Promise.all(imgs.map((el) => (el as HTMLImageElement).decode())));
  await button('Pack öffnen').click();
  const flying = await fan.evaluate((el) => {
    const motion = el.parentElement!.getAnimations({ subtree: true });
    for (const a of motion) a.pause();
    return [...el.querySelectorAll('button')].filter((el) => el.getAnimations().length > 0).length;
  });
  expect(total).toBe(20);
  expect(flying).toBe(total);
  for (const time of [280, 525, 1280, 1660, 1970, 2220, 2530, 2860, 4380]) {
    await fan.evaluate((el, time) => {
      for (const a of el.parentElement!.getAnimations({ subtree: true })) a.currentTime = time;
    }, time);
    if (time === 1970 || time === 2220) {
      const wrapper = page.locator('[data-starter-wrapper]');
      await expect(wrapper).toBeInViewport();
      await expect(wrapper).toHaveCSS('opacity', '1');
    }
    if (time === 2860) {
      await expect(page.locator('[data-starter-wrapper]')).not.toBeInViewport();
      const extents = await fan.locator('button').evaluateAll((cards) =>
        cards.map((card) => {
          const rect = card.getBoundingClientRect();
          return [rect.left, rect.right, rect.top + rect.height / 2];
        })
      );
      const heights = extents.map(([, , center]) => center);
      const width = await fan.evaluate((el) => el.clientWidth);
      expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(width * 0.3);
      expect(Math.min(...extents.map(([left]) => left))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...extents.map(([, right]) => right))).toBeLessThanOrEqual(size.width);
    }
    await shot('flight-' + time);
  }
  await expect(button('Mein Deck')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Map öffnen' })).toBeVisible();
  await button('Mein Deck').click();
  await expect(page.locator('[data-album-fan]').first()).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {}))
    );
  });
  await shot('deck');
});

test('Anmeldung B passt auf kurze und schmale Displays', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/onboarding-preview?variant=b&theme=dark', { waitUntil: 'domcontentloaded' });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const peeks = dialog.locator('figure img[src*="must-eat-"]');
  await expect(peeks).toHaveCount(2);
  await expect(peeks.first()).toBeVisible();
  expect(await peeks.evaluateAll((imgs) => imgs.flatMap((img) => img.getAnimations()).length)).toBe(
    0
  );
  for (const [width, height] of mobile
    ? [
        [320, 568],
        [375, 667],
        [390, 710],
        [430, 932],
        [768, 1024],
        [667, 375],
        [844, 390],
      ]
    : [
        [1024, 450],
        [1024, 600],
        [1280, 720],
        [1440, 900],
        [1920, 1080],
      ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        () =>
          dialog.evaluate((el) =>
            Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth)
          ),
        { message: width + '×' + height, timeout: 3000 }
      )
      .toBeLessThanOrEqual(1);
    await expect(dialog.getByRole('link').last()).toBeInViewport({ ratio: 1, timeout: 3000 });
    await page.screenshot({ path: '/tmp/et-review-small-' + width + '.png', scale: 'css' });
  }
});

test('Abgelaufener Link, anderer Browser, Überspringen und Wechsel zur Map', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'mobile');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const shot = async (name: string) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    });
    await page.screenshot({ path: '/tmp/et-review-mobile-' + name + '.png', scale: 'css' });
  };
  await page.goto('/onboarding-preview?step=expired');
  await expect(button('Zur Anmeldung')).toBeVisible();
  await shot('expired');
  await button('Zur Anmeldung').click();
  await button('Mit Google anmelden').click();
  await expect(button('Später einrichten')).toBeVisible();
  await shot('google');
  await button('Später einrichten').click();
  await expect(button('Pack öffnen')).toBeVisible();
  await button('Direkt ins Deck').click();
  await expect(page.locator('[data-album-fan]').first()).toBeVisible();
  await button('Alle Screens').click();
  await button('Anderer Browser').click();
  await expect(page.getByRole('textbox')).toBeVisible();
  await shot('address');
  await button('Schließen').click();
  await button('Karten').click();
  await page.getByRole('link', { name: 'Map öffnen' }).click();
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await page.screenshot({ path: '/tmp/et-review-mobile-map.png', scale: 'css' });
});

test('Die Karten blitzen bei verzögerter Packgrafik nicht vorab auf', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/pics/home/starter-pack-front.webp*', async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto('/onboarding-preview?variant=b', { waitUntil: 'domcontentloaded' });
  const cards = page.locator('figure img[src*="must-eat-"]');
  try {
    await expect(page.getByRole('textbox')).toBeEditable();
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toBeHidden();
  } finally {
    release();
  }
  await expect(cards.first()).toBeVisible();
  await expect(cards.last()).toBeVisible();
});

test('Mein Deck übernimmt drei Karten einzeln aus dem aktuellen Fächer', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  const shot = (name: string) =>
    page.screenshot({
      path: '/tmp/et-review-' + info.project.name + '-cover-' + name + '.png',
      scale: 'css',
    });
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/onboarding-preview?step=cards', { waitUntil: 'domcontentloaded' });
  const fan = page.locator('[data-reward-fan]');
  await expect(fan).toBeVisible();
  await fan.evaluate(async (el) => {
    await document.fonts.ready;
    await Promise.all([...el.querySelectorAll('img')].map((img) => img.decode()));
    await Promise.all(document.getAnimations().map((anim) => anim.finished));
  });
  const expected = await fan.evaluate((el) =>
    ['left', 'right', 'front'].map(
      (position) =>
        el.querySelector<HTMLImageElement>('[data-position="' + position + '"] img')!.src
    )
  );
  expect(new Set(expected).size).toBe(3);
  await shot('start');
  // Im ersten gerenderten Flug-Frame anhalten, auch wenn der Test-Runner unter Last ist.
  const timings = await page.getByRole('button', { name: 'Mein Deck' }).evaluate(
    (button) =>
      new Promise<number[]>((resolve, reject) => {
        const deadline = performance.now() + 4000;
        (button as HTMLButtonElement).click();
        function pause() {
          const animations = document
            .querySelector('[data-cover-flight]')
            ?.getAnimations({ subtree: true });
          if (animations?.length === 3) {
            document.getAnimations().forEach((a) => a.pause());
            resolve(animations.map((a) => a.effect!.getTiming().delay ?? 0));
          } else if (performance.now() > deadline) reject(new Error('Kein Flug mit drei Karten'));
          else requestAnimationFrame(pause);
        }
        requestAnimationFrame(pause);
      })
  );
  const flight = page.locator('[data-cover-flight]');
  expect(new Set(timings).size).toBe(3);
  for (const time of [305, 565, 870]) {
    await page.evaluate((t) => {
      document.getAnimations().forEach((a) => {
        a.currentTime = t;
      });
    }, time);
    await shot(String(time));
  }
  const drift = await flight.evaluate((layer) => {
    const images = document.querySelectorAll('[data-album-fan] img');
    return Math.max(
      ...[...layer.querySelectorAll('img')].map((card, i) => {
        const a = card.getBoundingClientRect();
        const b = images[i].getBoundingClientRect();
        return Math.hypot(
          (a.left + a.right - b.left - b.right) / 2,
          (a.top + a.bottom - b.top - b.bottom) / 2
        );
      })
    );
  });
  expect(drift).toBeLessThan(2);
  await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  await expect(flight).toHaveCount(0);
  const landed = page.locator('[data-album-fan] img');
  await expect(landed).toHaveCount(3);
  expect(
    await landed.evaluateAll((imgs) => imgs.map((img) => (img as HTMLImageElement).src))
  ).toEqual(expected);
  await expect(landed.last()).toBeVisible();
  await shot('landed');
  expect(errors).toEqual([]);
});

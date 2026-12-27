import { expect, test, type Locator } from './test';

for (const locale of ['de', 'en'] as const) {
  test(`catalogue cards zoom before opening their map spot (${locale})`, async ({ page, baseURL, isMobile }) => {
    const prefix = locale === 'en' ? '/en' : '';
    await page.emulateMedia({ reducedMotion: locale === 'en' ? 'reduce' : 'no-preference' });
    await page.goto(`${prefix}/must-eats`);
    const catalogueUrl = page.url();
    const zoom = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: locale === 'de' ? 'Großansicht schließen' : 'Close enlarged view', exact: true }) });
    const tap = async (card: Locator) => {
      await card.scrollIntoViewIfNeeded();
      await card.focus();
      await card.evaluate(element => element.addEventListener('pointerdown', () => {
        element.setAttribute('data-test-pressed-opacity', getComputedStyle(element).opacity);
      }, { once: true }));
      if (isMobile) await card.tap();
      else await card.click();
      await expect(card).toHaveAttribute('data-test-pressed-opacity', '1');
      await expect(page).toHaveURL(catalogueUrl);
      await expect(zoom).toBeVisible();
    };

    const card = page.locator('button[data-face="up"]').nth(1);
    await card.click();
    await expect(card).toHaveAttribute(isMobile ? 'aria-expanded' : 'aria-pressed', 'true');
    const preview = page.locator('[data-preview]');
    await expect(preview.getByRole('img')).toHaveAttribute('alt', (await card.locator('img').getAttribute('alt'))!);
    const enlarge = preview.getByRole('button', { name: /Karte vergrößern|enlarge card/ });
    await tap(enlarge);
    await expect(zoom.getByRole('link', { name: locale === 'de' ? 'Zum Spot' : 'View spot', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(zoom).toHaveCount(0);
    await expect(enlarge).toBeFocused();
    if (isMobile) {
      await preview.getByRole('button', { name: locale === 'de' ? 'Schließen' : 'Close', exact: true }).click();
      await expect(card).toBeFocused();
      await expect(preview).toHaveCount(0);
      await card.click();
    }

    const action = preview.getByRole('link', { name: locale === 'de' ? 'Zum Spot' : 'View spot', exact: true });
    const href = (await action.getAttribute('href'))!;
    expect(href).toMatch(new RegExp(`^${prefix}/map\\?(r|me)=`));
    await action.click();
    await expect(page).toHaveURL(new URL(href, baseURL).href);
    await expect(page.locator('[data-detail-root]').first()).toBeVisible();
    await expect(zoom).toHaveCount(0);
  });

  test(`album has no status filters and offers starter pack sign-in (${locale})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: locale === 'en' ? 'reduce' : 'no-preference' });
    await page.goto(locale === 'en' ? '/en/must-eats' : '/must-eats');
    await expect(page.getByRole('button', { name: /^(Verdeckt|Aufgedeckt|Revealed|Covered)\b/ })).toHaveCount(0);
    await expect(page.locator('button[data-face="down"]')).toHaveCount(0);
    await page.getByRole('button', { name: locale === 'de' ? 'Anmelden & sammeln' : 'Sign in & collect', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('textbox').first()).toBeVisible();
  });
}

test.describe('catalogue recommendations with JavaScript disabled', () => {
  test.use({ javaScriptEnabled: false });

  test('German booster poster keeps the packs and both actions inside the page', async ({ page, isMobile }) => {
    await page.setViewportSize(isMobile ? { width: 320, height: 700 } : { width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/must-eats');
    // Both offers are server-rendered. Show the account version without a login.
    await page.evaluate(() => { document.documentElement.dataset.auth = '1'; });
    const poster = page.locator('[data-pack-poster][data-offer="booster"]');
    await poster.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    await expect(poster.getByRole('link')).toHaveCount(2);
    for (const link of await poster.getByRole('link').all()) {
      await expect(link).toBeInViewport({ ratio: 1 });
    }
    if (!isMobile) {
      const frame = (await poster.boundingBox())!;
      const pack = (await poster.locator('[data-pack]').boundingBox())!;
      expect(pack.y - frame.y).toBeGreaterThan(40);
      expect(frame.y + frame.height - pack.y - pack.height).toBeGreaterThan(40);
    }
  });

  for (const locale of ['de', 'en'] as const) {
    test(`serves ordering tips and spot links in the initial ${locale} page`, async ({ page }) => {
      const prefix = locale === 'en' ? '/en' : '';
      await page.goto(`${prefix}/must-eats`);
      await expect(page).toHaveTitle(/Must Eats in Berlin/);
      const robots = page.locator('meta[name=robots]');
      await expect(robots).toHaveAttribute('content', /^index,\s*follow(?:,|$)/);
      await expect(robots).not.toHaveAttribute('content', /(?:^|,)\s*(?:noindex|nofollow|none)\s*(?:,|$)/i);

      const cards = page.locator('[data-band="open"] ol > li');
      await expect(cards.first()).toBeVisible();
      for (const card of await cards.all()) {
        await expect(card.getByRole('heading', { level: 3 })).not.toBeEmpty();
        await expect(card.getByRole('link')).toHaveAttribute('href', new RegExp(`^${prefix}/restaurant/.+$`));
        await expect(card.locator('[data-order-tip]')).not.toBeEmpty();
      }
      await expect(page.locator('[data-band="open"] img[src*="card-back"]')).toHaveCount(0);
    });
  }
});

for (const locale of ['de', 'en'] as const) {
  test(`catalogue walkthrough opens, pauses and replays (${locale})`, async ({ page }) => {
    const de = locale === 'de';
    await page.emulateMedia({ reducedMotion: de ? 'no-preference' : 'reduce' });
    await page.setViewportSize({ width: 441, height: 804 });
    await page.goto(de ? '/must-eats' : '/en/must-eats');
    const trigger = page.getByRole('button', { name: de ? 'So funktioniert’s' : 'How it works', exact: true });
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveCSS('text-align', 'left');
    const intro = (await page.locator('main header p').first().boundingBox())!;
    // The title overhangs its column slightly to align the first letter optically.
    const titleStart = await heading.evaluate(el =>
      el.getBoundingClientRect().left - parseFloat(getComputedStyle(el).marginLeft));
    expect(Math.abs(titleStart - intro.x)).toBeLessThan(2);
    for (const item of [trigger, page.locator('main header [data-guest-only]')]) {
      const box = (await item.boundingBox())!;
      expect(Math.abs(box.x - intro.x)).toBeLessThan(2);
    }
    await trigger.click();
    const dialog = page.locator('[data-must-eats-onboarding]');
    const control = (name: string) => dialog.getByRole('button', { name, exact: true });
    if (de) await control('Pause').click();
    await expect(control(de ? 'Abspielen' : 'Play')).toBeVisible();
    await expect(dialog.locator('img[src*="must-eat-image"]')).toHaveCount(3);
    await control(de ? 'Weiter' : 'Next').click();
    await expect(dialog.getByText(de ? /Standort/ : /location access/)).toBeVisible();
    for (const screen of ['kiez', 'detail']) {
      const shot = dialog.locator(`img[src$="kitten-deli-${screen}-${locale}.webp"]`);
      await expect(shot).toBeVisible();
      await expect(shot).toHaveJSProperty('naturalWidth', 440);
    }
    const flip = control(de ? 'Karte umdrehen' : 'Flip the card');
    await expect(flip).toBeInViewport();
    await flip.click();
    await expect(dialog.getByTestId('onb-flipper')).not.toHaveClass(/flipped/);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(control(de ? 'Weiter' : 'Next')).toBeInViewport({ ratio: 1 });
    await control(de ? 'Weiter' : 'Next').click();
    await expect(dialog.getByTestId('onb-actions-guest')).toBeVisible();
    await expect(dialog.getByTestId('onb-actions-auth')).toBeHidden();
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(control(de ? 'Anmelden' : 'Sign in')).toBeInViewport({ ratio: 1 });
    await control(de ? 'Nochmal' : 'Replay').click();
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(de ? 'Was ist ein Must Eat?' : 'What’s a Must Eat?');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
}

test('automatic Must Eats walkthrough demonstrates a visit without requesting location', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'One real-time run in addition to the manual navigation tests.');
  const locationRequests: string[] = [];
  await page.exposeFunction('trackLocationRequest', (name: string) => locationRequests.push(name));
  await page.addInitScript(() => {
    const track = (window as Window & { trackLocationRequest?: (name: string) => void }).trackLocationRequest;
    navigator.geolocation.getCurrentPosition = () => { track?.('position'); };
    navigator.geolocation.watchPosition = () => { track?.('watch'); return 0; };
  });
  await page.setViewportSize({ width: 440, height: 804 });
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await page.goto('/must-eats');
  const dialog = page.locator('[data-must-eats-onboarding]');
  const start = page.getByRole('button', { name: 'So funktioniert’s', exact: true });
  await expect(start).toBeVisible();
  const images = page.locator('button[data-face="up"] img');
  await expect.poll(() => images.evaluateAll(nodes =>
    nodes.slice(0, 4).filter(node => (node as HTMLImageElement).naturalWidth > 0).length
  )).toBe(4);
  await page.evaluate(() => document.fonts.ready);
  await start.click();
  await expect(dialog.getByRole('heading', { name: 'Was ist ein Must Eat?' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Vor Ort sammeln' })).toBeVisible();
  await expect(dialog.locator('img[src$="kitten-deli-kiez-de.webp"]')).toBeVisible();
  const spot = dialog.locator('img[src$="kitten-deli-detail-de.webp"]');
  await expect(spot).toHaveCSS('opacity', '0');
  await expect(spot).toHaveCSS('opacity', '1');
  // The emulator seeds a synthetic dish name for the same Kitten Deli card.
  const demo = dialog.getByTestId('onb-flipper').locator('img').first();
  await expect(demo).toHaveAttribute('src', /mustead-main-14[?]/);
  await expect(demo).toHaveAttribute('alt', /^(Sabich|CI Testgericht)$/);
  await expect(dialog.getByTestId('onb-flipper')).toHaveClass(/flipped/);
  await expect(dialog.getByTestId('onb-flipper')).not.toHaveClass(/flipped/);
  await expect(dialog.getByRole('heading', { name: 'Dein Starter Pack' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Nochmal' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Anmelden', exact: true })).toBeInViewport();
  await expect.poll(() => dialog.getByTestId('onb-starter-pack').locator('img').evaluate(
    (img: HTMLImageElement) => img.naturalWidth
  )).toBeGreaterThan(0);
  expect(locationRequests).toEqual([]);
  await expect(page).toHaveURL(/\/must-eats$/);
});

import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`homepage magazine opens its selected article (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const magazine = page.locator('[data-hub-magazine]');
    const cover = magazine.locator("ol > li[data-selected='true'] > a");
    const mobile = await page.evaluate(() => matchMedia('(max-width: 599.98px) and (orientation: portrait)').matches);
    const scripts = Promise.withResolvers<void>();
    if (mobile) {
      // Nur Nachladungen beim Scrollen blockieren. Der erste Seitenaufbau
      // setzt die Stapelpositionen bereits außerhalb des sichtbaren Bereichs.
      await expect(magazine.locator('ol > li').first()).not.toHaveCSS('transform', 'none');
      await page.route('**/_next/static/chunks/**', async route => {
        if (route.request().resourceType() === 'script') await scripts.promise;
        await route.continue();
      });
    }
    await cover.scrollIntoViewIfNeeded();
    await expect(magazine.locator('[data-issue-preview]')).toHaveCount(await magazine.locator('[data-magazine-cover]').count());
    let printedTitle = '';
    if (mobile) {
      // Am Telefon ein Stapel: das oberste Heft zur Seite wischen.
      const next = magazine.getByRole('button', { name: /Nächste Ausgabe/ });
      await expect(next).toHaveCount(0);
      const first = await cover.getAttribute('href');
      const box = (await cover.boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.05, box.y + box.height / 2, { steps: 8 });
      await page.mouse.up();
      scripts.resolve();
      await expect(cover).not.toHaveAttribute('href', first!);
      await expect(page).toHaveURL(/\/$/);
    } else if (reduced) {
      await cover.hover();
      await expect(cover.locator('[data-issue-preview]')).toBeHidden();
    } else {
      await cover.hover();
      const pageInside = cover.locator('[data-issue-preview]');
      await expect(pageInside).toBeVisible();
      const print = pageInside.locator('[data-print]');
      expect(await cover.getAttribute('href')).toContain(await print.getAttribute('data-print'));
      printedTitle = await print.locator('header > div > span').first().innerText();
      expect(printedTitle.length).toBeGreaterThan(0);
      await expect(magazine.locator('[data-issue-preview]:visible')).toHaveCount(1);
      await expect.poll(async () => Number(await pageInside.getAttribute('data-turn'))).toBeGreaterThan(.19);
      const strips = cover.locator('[data-sheet] > div');
      const tilt = () => strips.evaluateAll(items => items.map(el => new DOMMatrix(getComputedStyle(el).transform).m11));
      const angles = await tilt();
      expect(angles[0]).toBeGreaterThan(.5);
      expect(angles.at(-1)).toBeLessThan(.12);
      expect(angles.at(-1)).toBeGreaterThan(0);
      await page.mouse.move(2, 2);
      await expect(pageInside).toBeHidden();
      await cover.hover();
      await expect(pageInside).toBeVisible();
    }
    const href = await cover.getAttribute('href');
    await cover.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator('h1')).toBeVisible();
    if (printedTitle) await expect(page.locator('h1')).toHaveText(printedTitle);
  });
  test(`Remy reacts without moving the portrait (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const portrait = page.getByRole('button', { name: 'Remys nächste Pose zeigen' });
    const figure = portrait.locator('[data-mood]');
    const stage = page.locator('[data-hub-fragremy]');
    await portrait.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await expect(portrait).toBeInViewport();
    await expect.poll(() => figure.locator('img').first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(portrait).toHaveAttribute('data-in-view', '');
    await figure.evaluate(async el => {
      await Promise.all(el.getAnimations().map(animation => animation.finished));
    });
    const origin = (await figure.boundingBox())!;
    const section = (await stage.boundingBox())!;
    expect(Math.abs(origin.y + origin.height - section.y - section.height)).toBeLessThan(1);
    await page.locator('[data-fragremy-chips] button').first().focus();
    await expect(figure).toHaveAttribute('data-mood', 'pizza');
    if (reduced) await expect(figure.locator('[data-frame]')).toHaveCount(0);
    else await expect(figure.locator('[data-frame]')).toHaveCount(1);
    expect(await figure.boundingBox()).toEqual(origin);
    await portrait.click();
    const drawing = portrait.locator('picture img');
    await expect.poll(() => drawing.evaluate((img: HTMLImageElement) =>
      img.complete && img.naturalWidth > 0 ? img.currentSrc : ''
    )).toMatch(reduced ? /\/pose-21\.webp$/ : /\/fries\.webp$/);
    await expect(figure).toBeHidden();
    await expect(page.getByRole('textbox', {name:'Deine Frage an Remy'})).toBeVisible();
  });
}
test('districts lead to their existing pages',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  await page.getByRole('region',{name:'Berlin entdecken'}).getByRole('link',{name:'Mitte',exact:true}).click();
  await expect(page).toHaveURL(/\/bezirk\/mitte$/);
  await expect(page.locator('h1')).toBeVisible();
});

test('magazine keeps its issue on a short drag, cancellation and vertical scroll', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'Touch gestures via CDP');
  await page.goto('/');
  const cover = page.locator("[data-hub-magazine] ol > li[data-selected='true'] > a");
  await expect(page.locator('[data-hub-magazine] ol > li').first()).not.toHaveCSS('transform', 'none');
  await cover.scrollIntoViewIfNeeded();
  const first = await cover.getAttribute('href');
  const session = await page.context().newCDPSession(page);
  const gesture = async (dx: number, dy: number, cancel = false) => {
    const box = (await cover.boundingBox())!;
    const x = box.x + box.width * 0.75;
    const y = box.y + box.height / 2;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }],
      });
    }
    await session.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
  };
  await gesture(-40, 0);
  await expect(cover).toHaveAttribute('href', first!);
  await gesture(-180, 0, true);
  await expect(cover).toHaveAttribute('href', first!);
  await gesture(-180, 8);
  await expect(cover).not.toHaveAttribute('href', first!);
  const second = await cover.getAttribute('href');
  const before = await page.evaluate(() => scrollY);
  await gesture(-5, -120);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  await expect(cover).toHaveAttribute('href', second!);
  await expect(page).toHaveURL(/\/$/);
  await session.detach();
});

test('homepage magazine pairs older covers with their stories and ends with the archive', async ({ page }) => {
  await page.goto('/');
  const magazine = page.locator('#hub-magazine');
  const issues = magazine.locator('ol:last-of-type [data-home-issue]:visible');
  await expect(issues.first()).toBeVisible();
  for (const issue of await issues.all()) {
    await expect(issue.locator('time')).toBeVisible();
    await expect(issue.getByRole('heading', { level: 3 })).toBeVisible();
    await expect(issue.locator('h3 + p')).toHaveText(/\S+/);
  }
  for (const issue of await magazine.locator('[data-home-issue]:visible').all()) {
    const title = issue.locator('h3');
    if (await title.count()) {
      await expect(issue).toHaveAccessibleName(/^Issue \d+ .+/i);
    } else {
      await expect(issue).toHaveAccessibleName(/\S+/);
    }
  }
  const archive = magazine.getByRole('link', { name: 'Alle Ausgaben', exact: true });
  await expect(archive).toHaveAttribute('href', '/news');
  const last = (await issues.last().boundingBox())!;
  expect((await archive.boundingBox())!.y).toBeGreaterThan(last.y + last.height);
});

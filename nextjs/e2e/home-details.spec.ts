import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`homepage magazine opens the featured article (${reduced})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const magazine = page.locator('[data-hub-magazine]');
    const cover = magazine.locator('[data-home-issue]').first();
    const mobile = await page.evaluate(() => matchMedia('(max-width: 599.98px) and (orientation: portrait)').matches);
    await cover.scrollIntoViewIfNeeded();
    await expect(magazine.locator('[data-issue-preview]')).toHaveCount(await magazine.locator('[data-magazine-cover]').count());
    let printedTitle = '';
    if (mobile) {
      const read = magazine.getByRole('link', { name: /^Artikel lesen/ });
      await expect(read).toHaveAttribute('href', (await cover.getAttribute('href'))!);
      await expect(magazine.getByRole('heading', { name: 'Frühere Ausgaben' })).toBeVisible();
    } else if (reduced || await page.evaluate(() => innerWidth >= 1024)) {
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
    await stage.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(portrait).toBeInViewport();
    await expect.poll(() => figure.locator('img').first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(portrait).toHaveAttribute('data-in-view', '');
    await figure.evaluate(async el => {
      await Promise.all(el.getAnimations().map(animation => animation.finished));
    });
    const origin = (await figure.boundingBox())!;
    const mobile = await page.evaluate(() => matchMedia('(max-width: 599.98px) and (orientation: portrait)').matches);
    const section = (await stage.boundingBox())!;
    const baseline = mobile ? (await stage.locator('form').boundingBox())!.y : section.y + section.height;
    expect(Math.abs(origin.y + origin.height - baseline)).toBeLessThan(1);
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

test('homepage magazine shows one feature and two columns of linked back issues on phones', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const magazine = page.locator('#hub-magazine');
  const links = magazine.locator('[data-home-issue]:visible');
  await expect(links).toHaveCount(7);
  const hrefs = await links.evaluateAll(items => items.map(el => el.getAttribute('href')));
  expect(new Set(hrefs).size).toBe(7);
  const [lead, ...covers] = await links.locator('[data-magazine-cover]').evaluateAll(items =>
    items.map(el => el.getBoundingClientRect().toJSON())
  );
  expect(lead.width).toBeGreaterThan(covers[0].width * 1.4);
  expect(lead.bottom).toBeLessThan(covers[0].top);
  for (let i = 0; i < covers.length; i += 2) {
    expect(covers[i].right).toBeLessThan(covers[i + 1].left);
    expect(covers[i].top).toBeCloseTo(covers[i + 1].top, 0);
    if (i) expect(covers[i].top).toBeGreaterThan(covers[i - 1].bottom);
  }
  await links.nth(2).click();
  await expect(page).toHaveURL(new RegExp(`${hrefs[2]}$`));
  await expect(page.locator('h1')).toBeVisible();
});

test('homepage magazine pairs older covers with their stories and ends with the archive', async ({ page }) => {
  await page.goto('/');
  const magazine = page.locator('#hub-magazine');
  const issues = magazine.locator('ol [data-home-issue]:visible');
  await expect(issues).toHaveCount(6);
  for (const issue of await issues.all()) {
    await expect(issue.getByRole('heading', { level: 4 })).toHaveAccessibleName(/\S+/);
    await expect(issue.locator('time:visible')).toHaveText(/^\d{1,2}\. \S+ \d{4}$/);
    await expect(issue.locator('p:visible')).toHaveText(/\S+/);
  }
  if (await page.evaluate(() => matchMedia('(min-width: 1024px)').matches)) {
    const tops = await issues.evaluateAll(links => links.map(link => link.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(2);
    const covers = magazine.locator('[data-magazine-cover]');
    await expect(covers).toHaveCount(7);
    for (const cover of await covers.all()) {
      const { ratio, tilt } = await cover.evaluate(el => {
        const art = el.parentElement!;
        const angle = getComputedStyle(art).rotate === 'none' ? getComputedStyle(art.parentElement!).rotate : getComputedStyle(art).rotate;
        return { ratio: el.clientWidth / el.clientHeight, tilt: Math.abs(parseFloat(angle)) };
      });
      expect(ratio).toBeCloseTo(.75, 2);
      expect(tilt).toBeGreaterThanOrEqual(7);
      await cover.scrollIntoViewIfNeeded();
      const art = cover.locator('[data-cover-look] img').first();
      await expect.poll(() => art.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    await expect(magazine.locator('[data-sheet], [data-print]')).toHaveCount(0);
  }
  const archive = magazine.getByRole('link', { name: 'Alle Ausgaben', exact: true });
  await expect(archive).toHaveAttribute('href', '/news');
  const last = (await issues.last().boundingBox())!;
  expect((await archive.boundingBox())!.y).toBeGreaterThan(last.y + last.height);
});

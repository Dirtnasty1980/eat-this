import type { Locator, Page } from '@playwright/test';
import { expect, test } from './test';
import AxeBuilder from '@axe-core/playwright';

for (const [theme, ground] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(21, 18, 14)']]) {
  test(`the magazine transition keeps the ${theme} theme through the zoom`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript((value) => localStorage.setItem('et-theme', value), theme);
    await page.goto('/news');
    const link = page.locator('[data-current-issue]');
    const href = await link.getAttribute('href');
    if (isMobile) {
      await page.evaluate(() => window.scrollTo({ top: 72, behavior: 'instant' }));
      await expect(link.locator('[data-issue-preview]')).toBeHidden();
      await expect(page.locator('#news [data-sheet], #news [data-print]')).toHaveCount(0);
    } else {
      await link.hover();
      await expect(link.locator('[data-issue-preview]')).toBeVisible();
      await expect(page.locator('[data-sheet]')).toHaveCount(1);
    }
    await expect(page.locator('html')).toHaveCSS('background-color', ground);

    if (isMobile) await link.tap();
    else await link.click();
    const backdrop = page.locator('[class*="MagazineOpen_table"]');
    await expect(backdrop).toHaveCSS('background-color', ground);
    const zoom = await page.waitForFunction(() => {
      const book = document.querySelector('[class*="MagazineOpen_book"]');
      const inside = book?.querySelector(':scope > [class*="MagazineSheet_inside"]');
      if (!inside || !book?.getAnimations().some((animation) =>
        animation.playState === 'running' && animation.effect?.getTiming().duration === 480
      )) return;
      const surfaces = ['[class*="MagazineOpen_edge"]', '[class*="MagazineOpen_paper"]', '[data-page="news-article"]'];
      return surfaces.map((selector) => {
        const surface = document.querySelector(selector);
        return surface && getComputedStyle(surface).backgroundColor;
      });
    }, undefined, { timeout: 10_000 });
    expect(await zoom.jsonValue()).toEqual([ground, ground, ground]);
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(backdrop).toHaveCount(0);
    await expect(page.locator('html')).toHaveCSS('background-color', ground);
  });
}

for (const [path, shelf] of [
  ['/', 'Magazin'],
  ['/kategorie', 'Magazin'],
  ['/en/kategorie', 'Magazine'],
  ['/map?r=material&cat=coffee', 'Im Magazin'],
  ['/en/map?r=material&cat=coffee', 'In the magazine'],
] as const) {
  test(`the inside left of the spine never shows the front artwork on ${path}`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(path);
    const cover = page.getByRole('region', { name: shelf, exact: true }).locator('[data-magazine-cover]').first();
    await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (isMobile) await cover.tap();
    else {
      await cover.hover();
      if (path !== '/') await expect(cover.locator('[data-sheet]')).toBeVisible();
      await cover.click();
    }
    const faces = await page.waitForFunction(() => {
      const book = document.querySelector('[class*="MagazineOpen_book"]');
      const strips = Array.from(book?.querySelectorAll('[class*="MagazineSheet_strip"]') ?? []);
      if (!book || !strips[0]?.getAnimations().length) return;
      const animations = strips.flatMap(strip => strip.getAnimations({ subtree: true }));
      for (const animation of animations) animation.pause();
      // A preview starts partially open. Sample both sides of the instant
      // when the innermost strip crosses the spine on a closed cover.
      const spine = book.getBoundingClientRect().left;
      return [.45, .47, .489, .51, .65, .95].map(progress => {
        for (const animation of animations) {
          animation.currentTime = Number(animation.effect!.getTiming().duration) * progress;
        }
        return strips.filter(strip => {
          const rect = strip.getBoundingClientRect();
          return rect.width > .5 && rect.right <= spine + .1;
        }).map(strip => Array.from(strip.children, side => getComputedStyle(side).opacity));
      });
    });
    const samples = await faces.jsonValue() ?? [];
    expect(samples).toHaveLength(6);
    for (const sample of samples) {
      expect(sample.length).toBeGreaterThan(0);
      for (const sides of sample) expect(sides).toEqual(['0', '1']);
    }
  });
}

for (const locale of ['de', 'en'] as const) {
  test(`opening a homepage issue unfolds the cover before showing the article (${locale})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(locale === 'de' ? '/' : '/en');
    const issue = page.locator('[data-hub-magazine] [data-home-issue]:visible').nth(locale === 'de' ? 0 : 2);
    const href = await issue.getAttribute('href');
    if (isMobile) await issue.tap();
    else await issue.click();
    const book = page.locator('[class*="MagazineOpen_book"]');
    await expect(book.locator('[class*="MagazineSheet_strip"]').first()).toBeVisible({ timeout: 5000 });
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator('article h1')).toBeVisible();
    await expect(book).toHaveCount(0);
  });

  for (const [width, height, reduced] of [[375, 812, false], [568, 320, true], [667, 375, true], [1440, 1000, false]] as const) {
    test(`magazine archive ${locale} ${width}x${height}`, async ({ page, isMobile }) => {
      test.skip(isMobile ? width === 1440 : width !== 1440, 'Phone projects use phone viewports; the desktop project uses the desktop viewport.');
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await page.goto(`${locale === 'en' ? '/en' : ''}/news`);
      await expect(page.locator('[data-current-issue]')).toBeVisible();
      await expect(page.getByRole('searchbox')).toHaveCount(0);
      await expect(page.getByRole('combobox')).toHaveCount(0);
      await expect(page.getByRole('link', { name: locale === 'de' ? 'Im Archiv stöbern' : 'Browse the archive', exact: true })).toHaveCount(0);
      const recent = page.locator('[data-recent-issues]');
      await expect(recent.getByRole('link')).toHaveCount(2);
      if (isMobile && !reduced) {
        for (const cover of await recent.locator('[data-magazine-cover]').all()) {
          await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await expect(cover).toBeInViewport();
        }
      }
      if (width > height) {
        await recent.getByRole('heading', { level: 2 }).first().scrollIntoViewIfNeeded();
        await page.screenshot({ path: `/tmp/eat-this-magazine-recent-${locale}-${width}.png` });
      }
      const archive = page.getByRole('region', { name: locale === 'de' ? 'Magazinarchiv' : 'Magazine archive', exact: true });
      const fan = page.locator('#news header [data-magazine-cover]');
      const fanWidths = await fan.evaluateAll(nodes => nodes.map(n => n.clientWidth));
      expect(fanWidths[0]).toBeGreaterThan(fanWidths[1] * 1.1);
      const firstIssue = archive.getByRole('link').first();
      await firstIssue.scrollIntoViewIfNeeded();
      await expect(firstIssue).toBeInViewport();
      if (width < 600) {
        const gap = await archive.getByRole('listitem').evaluateAll(items =>
          items[1].getBoundingClientRect().top - items[0].getBoundingClientRect().bottom
        );
        expect(gap).toBeGreaterThanOrEqual(72);
      }
      await expect(archive.getByRole('searchbox')).toHaveCount(0);
      await expect(archive.getByRole('combobox')).toHaveCount(0);
      expect(await archive.getByRole('listitem').count()).toBeGreaterThan(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const axe = await new AxeBuilder({ page }).include('main#news')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(axe.violations.map(({ id }) => id)).toEqual([]);
      await page.screenshot({ path: `/tmp/eat-this-magazine-${locale}-${width}.png` });
      const link = archive.getByRole('link').first();
      await link.scrollIntoViewIfNeeded();
      const frame = link.locator('[data-magazine-cover]');
      const expectedWidth = width < 640 ? Math.min(320, (width - 40) * .8) : width * .23;
      expect(await frame.evaluate(el => el.clientWidth)).toBeGreaterThanOrEqual(Math.floor(expectedWidth));
      if (width >= 1024) {
        const front = (await fan.first().boundingBox())!;
        const title = (await page.locator('#news-current').boundingBox())!;
        expect(title.x + title.width).toBeLessThan(front.x);
        const items = await archive.getByRole('listitem').evaluateAll(nodes => nodes.slice(0, 5).map(el => {
          const box = el.getBoundingClientRect();
          const cover = el.querySelector('[data-magazine-cover]')!.getBoundingClientRect();
          const copy = el.querySelector('h3')!.getBoundingClientRect();
          return { top: box.top, width: box.width, below: copy.top > cover.bottom, beside: copy.left > cover.right };
        }));
        expect(items.slice(0, 3).every(i => i.top === items[0].top && i.below)).toBe(true);
        expect(items[3].top).toBeGreaterThan(items[0].top);
        expect(items.slice(3).every(i => i.top === items[3].top && i.beside && i.width > items[0].width)).toBe(true);
      }
      await expect(link.getByRole('heading', { level: 3 })).toBeVisible();
      await expect(link.locator('time')).toBeVisible();
      await expect(link.locator('h3 + p')).toBeVisible();
      await frame.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      if (!isMobile) await frame.hover();
      const inside = frame.locator('[data-issue-preview]');
      if (isMobile || reduced) {
        await expect(inside).toBeHidden();
        await expect(page.locator('#news [data-sheet], #news [data-print]')).toHaveCount(0);
      } else {
        await expect(inside).toBeVisible();
        const print = inside.locator('[data-print]');
        expect(await link.getAttribute('href')).toContain(await print.getAttribute('data-print'));
        await expect(archive.locator('[data-sheet]')).toHaveCount(1);
        const sheet = frame.locator('[data-sheet]');
        expect(await sheet.evaluate(el => el.clientWidth === el.parentElement!.clientWidth)).toBe(true);
        await expect(sheet.locator('[data-print]')).toHaveCount(0);
      }
      if (width > height) {
        expect((await frame.boundingBox())!.width).toBeGreaterThanOrEqual(140);
      }
      await page.screenshot({ path: `/tmp/eat-this-magazine-archive-${locale}-${width}.png` });
      const href = await link.getAttribute('href');
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
  }
}

for (const [name, path, count] of [
  ['category', '/kategorie', 3],
  ['restaurant', '/restaurant/al-catzone-pizzeria', 1],
  ['category single', '/kategorie/pizza', 1],
  ['category pair', '/kategorie/drinks', 2],
  ['category trio', '/kategorie/sweets', 3],
  ['district single', '/bezirk/prenzlauer-berg', 1],
  ['district', '/bezirk/charlottenburg', 2],
  ['district pair', '/bezirk/mitte', 2],
] as const) {
  test(`${name} magazines show their titles and only open on deliberate activation`, async ({
    page, isMobile, browserName,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    if (isMobile) await page.setViewportSize({ width: 430, height: 804 });
    await page.goto(path);
    const shelf = page.getByRole('region', { name: name === 'restaurant' ? 'Im Magazin' : 'Magazin', exact: true });
    const links = shelf.locator('a[href^="/news/"]');
    await expect(links).toHaveCount(count);
    if (path === '/bezirk/charlottenburg') {
      await expect(links.nth(0)).toHaveAttribute('href', '/news/restaurants-charlottenburg');
      await expect(links.nth(1)).toHaveAttribute('href', '/news/restaurants-kantstrasse');
    }
    for (const link of await links.all()) {
      const title = link.locator('strong');
      await expect(title).toBeVisible();
      const date = link.locator('time[datetime]');
      await expect(date).toBeVisible();
      const issue = await link.locator('[data-magazine-cover]').getAttribute('data-cover-issue');
      await expect(link).toHaveAccessibleName(`Issue ${issue} · ${await date.innerText()} ${await title.textContent()}`);
      // Measure one frame, even when the webfont reflows the text above the shelf.
      const [coverBox, titleBox, metaBox] = await link.evaluate(el => [
        el.querySelector('[data-magazine-cover]')!,
        el.querySelector('strong')!,
        el.querySelector('time')!.parentElement!,
      ].map(node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return { x, y, width, height };
      }));
      expect(titleBox.x).toBeGreaterThan(coverBox.x + coverBox.width);
      expect(metaBox.y + metaBox.height).toBeLessThan(titleBox.y);
      expect(metaBox.x).toBeGreaterThan(coverBox.x + coverBox.width);
      expect((metaBox.y + titleBox.y + titleBox.height) / 2).toBeCloseTo(coverBox.y + coverBox.height / 2, 0);
    }
    if (name !== 'restaurant') {
      const heading = shelf.getByRole('heading', { level: 2 });
      await expect(heading).toHaveCSS('text-align', 'left');
      const rows = await links.evaluateAll(items => items.map(item => ({
        top: item.getBoundingClientRect().top,
        bottom: item.getBoundingClientRect().bottom,
        width: item.querySelector<HTMLElement>('[data-magazine-cover]')!.offsetWidth,
        background: getComputedStyle(item.parentElement!).backgroundColor,
      })));
      expect(new Set(rows.map(row => row.width)).size).toBe(1);
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i].top).toBeCloseTo(rows[i - 1].bottom, 0);
        expect(rows[i].background).not.toBe(rows[i - 1].background);
        expect(rows[i].background).toBe(rows[i % 2].background);
      }
    }

    const first = links.first();
    const href = await first.getAttribute('href');
    const cover = first.locator('[data-magazine-cover]');
    await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (isMobile) {
      if (browserName === 'chromium') {
        await swipeCover(page, cover);
      }
      await expect(page).toHaveURL(path);
      await expect(shelf.locator('[data-sheet], [data-print]')).toHaveCount(0);
      await cover.tap();
    } else {
      await cover.hover();
      await expect(cover.locator('[data-sheet]')).toBeVisible();
      await first.locator('strong').click();
    }
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
}

async function swipeCover(page: Page, cover: Locator) {
  const session = await page.context().newCDPSession(page);
  const before = await page.evaluate(() => scrollY);
  const box = (await cover.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let dy = 10; dy <= 120; dy += 10) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - dy }] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  await session.detach();
}

test('Mitte keeps inline and closing issues still on touch and opens only the tapped article', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile, 'Touch layout');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/news/restaurants-mitte');
  const inline = page.locator('[data-article-content] a:has([data-magazine-cover])');
  const related = page.locator('[aria-labelledby="more-issues"] li a');
  await expect(inline).toHaveCount(1);
  await expect(related).toHaveCount(3);
  await expect(related.first()).toHaveAttribute('href', '/news/essen-torstrasse');
  await expect(page.locator('article a[href="/news/essen-torstrasse"]')).toHaveCount(1);
  for (const link of [inline, related.first()]) {
    const cover = link.locator('[data-magazine-cover]');
    await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const pose = () => cover.locator('..').evaluate(el => [getComputedStyle(el).transform, getComputedStyle(el).rotate]);
    const initial = await pose();
    if (browserName === 'chromium') await swipeCover(page, cover);
    await expect(page).toHaveURL('/news/restaurants-mitte');
    expect(await pose()).toEqual(initial);
    await expect(link.locator('[data-issue-preview]')).toBeHidden();
    await expect(link.locator('[data-sheet], [data-print]')).toHaveCount(0);
    await expect(link.locator('time')).toBeVisible();
  }
  await related.first().tap();
  await expect(page).toHaveURL('/news/essen-torstrasse');
});

test('Crapulix keeps the front facing out until the magazine turns', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/map?r=crapulix');
  const cover = page.getByRole('region', { name: 'Im Magazin', exact: true }).locator('[data-magazine-cover]').first();
  await cover.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const photos = cover.locator(':scope > [data-cover-look] img');
  await expect(cover.locator('[data-cover-look="illustrated"]')).toBeVisible();
  await expect(photos).toHaveCount(1);
  await expect(photos).toHaveAttribute('src', /gouache-crapulix-de-/);
  for (const img of await photos.all()) {
    await expect(img).toHaveAttribute('loading', 'eager');
    await expect(img).toHaveAttribute('srcset', /\d+w/);
  }
  if (!isMobile) await cover.hover();
  await expect(cover.locator('[data-sheet]')).toBeVisible();
  expect(await photos.evaluateAll(images => images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  if (isMobile) await cover.tap();
  else await cover.click();
  const back = page.locator('[class*="MagazineOpen_book"] [class*="MagazineSheet_back_"]').first();
  await expect(back).toHaveCSS('opacity', '0', { timeout: 3000 });
  // A repeated offset alone interpolates back to the initial face at the end.
  await page.waitForFunction(() => {
    const back = document.querySelector('[class*="MagazineOpen_book"] [class*="MagazineSheet_back_"]');
    const frames = (back?.getAnimations()[0]?.effect as KeyframeEffect | undefined)?.getKeyframes();
    return frames?.at(-1)?.opacity === '1' && frames.at(-1)?.computedOffset === 1;
  });
  await expect(page).toHaveURL(/\/news\/crapulix-croissant-steglitz$/);
  await expect(page.locator('[class*="MagazineOpen_overlay"]')).toHaveCount(0);
  await expect(page.locator('article h1')).toBeVisible();
});

test('the first tap can lift a full-sized cover before further stylesheets arrive', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/map?r=crapulix');
  const cover = page.getByRole('region', { name: 'Im Magazin', exact: true }).locator('[data-magazine-cover]').first();
  await expect(cover).toBeAttached();
  let release!: () => void;
  const styles = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/_next/static/css/**', async route => {
    await styles;
    await route.continue();
  });
  try {
    await cover.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    if (isMobile) await cover.tap();
    else await cover.click();
    const book = page.locator('[class*="MagazineOpen_book"]');
    await expect(book).toBeAttached({ timeout: 5000 });
    expect(await book.evaluate(el => el.clientHeight)).toBeGreaterThan(200);
    await expect(book.locator('[class*="MagazineSheet_strip"]').first()).toHaveCSS('position', 'absolute');
  } finally {
    release();
  }
  await expect(page.locator('article h1')).toBeVisible();
});

test('hover keeps the printed cover until every folding strip is ready', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Mouse hover');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (this.closest('[data-sheet]')) {
        await new Promise<void>(resolve => window.addEventListener('release-paper', () => resolve(), { once: true }));
      }
    };
  });
  for (const [url, selector, width] of [['/', '[data-home-issue]', 1023], ['/news', '[data-current-issue]', 1440]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    const link = page.locator(selector).first();
    const art = link.locator('[data-magazine-cover] > [data-cover-look]');
    const sheet = link.locator('[data-sheet]');
    await link.hover();
    await expect(sheet).toHaveCount(1);
    await expect(art).toHaveCSS('opacity', '1');
    await expect(sheet).toBeHidden();
    await page.mouse.move(1, 1);
    await expect(sheet).toHaveCount(0);
    await link.hover();
    await expect(sheet).toHaveCount(1);
    await expect(art).toHaveCSS('opacity', '1');
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('release-paper')));
      await expect(sheet).toBeVisible({ timeout: 250 });
    }).toPass({ timeout: 4000 });
    await expect(link.locator('[data-issue-preview]')).toBeVisible();
    if (url === '/') {
      // Desktop home issues lift as closed covers, including after a resize.
      await page.setViewportSize({ width: 1440, height: 900 });
      await link.hover();
      await expect(link.locator(':scope > [aria-hidden="true"]')).toHaveCSS('translate', '0px -5px');
      await expect(sheet).toHaveCount(0);
      await expect(art).toHaveCSS('opacity', '1');
      await expect(link.locator('[data-issue-preview]')).toBeHidden();
    }
    await page.mouse.move(1, 1);
    await expect(sheet).toHaveCount(0);
    await expect(art).toHaveCSS('opacity', '1');
  }
});

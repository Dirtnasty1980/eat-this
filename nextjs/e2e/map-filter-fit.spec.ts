import type { Locator } from '@playwright/test';
import { expect, test } from './test';

async function expectTape(control: Locator, state: 'inactive' | 'open' | 'selected', theme = 'light') {
  await expect.poll(() => control.evaluate(el => {
    const tape = getComputedStyle(el, '::after');
    return [tape.borderImageSource, tape.backgroundColor, tape.maskImage];
  })).toEqual(state !== 'inactive'
    ? ['none', state === 'open' ? 'rgb(18, 106, 67)' : 'rgb(168, 43, 46)', expect.stringMatching(/gaffer-2-white/)]
    : [expect.stringMatching(theme === 'light' ? /gaffer-2-black/ : /gaffer-2-white/), 'rgba(0, 0, 0, 0)', 'none']);
}

for (const locale of ['de', 'en']) {
  test(`all map filter values stay fully readable with all four filters active (${locale})`, async ({ page }, info) => {
    await page.goto(`${locale === 'en' ? '/en' : ''}/map?cat=must-eats&bezirk=charlottenburg&price=10&open=1`, { waitUntil: 'domcontentloaded' });
    const row = page.locator('[data-filter-chip-row]');
    const district = row.getByRole('button', { name: 'Charlottenburg', exact: true });
    const clearDistrict = row.getByRole('button', { name: /: (Bezirk|District)$/ });
    await expect(district).toBeVisible();
    const widths = info.project.name === 'desktop' ? [1024, 1280, 1440] : [320, 360, 375, 390, 410, 421];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => row.evaluate(el => {
        const chips = [...el.children].map(chip => chip.getBoundingClientRect());
        const bounds = el.getBoundingClientRect();
        return el.scrollWidth <= el.clientWidth &&
          chips.every(box => Math.abs(box.top - chips[0].top) < 1 && box.left >= bounds.left && box.right <= bounds.right) &&
          [...el.querySelectorAll('button')].every(button => button.getBoundingClientRect().width >= 24);
      })).toBe(true);
      await expect.poll(() => row.locator('[class*="filterChipLabel"]').evaluateAll(labels =>
        labels.length === 4 && labels.every(label => {
          const style = getComputedStyle(label);
          return style.textOverflow !== 'ellipsis' && label.scrollWidth <= label.clientWidth + 1 && label.scrollHeight <= label.clientHeight + 1;
        })
      )).toBe(true);
      if (width < 768) {
        await expect(clearDistrict).toHaveCSS('height', '44px');
      }
      if (width >= 1024) {
        await expect.poll(async () => {
          const menu = await page.getByRole('button', { name: locale === 'en' ? 'Menu' : 'Menü', exact: true }).boundingBox();
          const chip = await district.boundingBox();
          return Math.abs(menu!.y + menu!.height / 2 - chip!.y - chip!.height / 2);
        }).toBeLessThan(1);
      }
    }
    const open = row.getByRole('button', { name: locale === 'en' ? 'Open now' : 'Geöffnet', exact: true });
    await open.scrollIntoViewIfNeeded();
    await expect(open).toHaveAttribute('aria-pressed', 'true');
    await expect(open).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expectTape(open, 'open');
    await open.click();
    await expect(open).toHaveAttribute('aria-pressed', 'false');
    await expect(open).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expectTape(open, 'inactive');
    await open.click();
    await expect(open).toHaveAttribute('aria-pressed', 'true');
    await district.scrollIntoViewIfNeeded();
    await district.click();
    await expect(district).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(district).toHaveAttribute('aria-expanded', 'false');
    await expectTape(district.locator('..'), 'selected');
    await clearDistrict.click();
    await expect(row.getByRole('button', { name: locale === 'en' ? 'District' : 'Bezirk', exact: true })).toBeVisible();
    await expect(open).toHaveAttribute('aria-pressed', 'true');
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`search clears the menu and filters follow the palette (${theme})`, async ({ page, isMobile }) => {
    await page.addInitScript(value => localStorage.setItem('et-theme', value), theme);
    await page.goto('/map');
    const toolbar = page.getByRole('search');
    const open = page.locator('[data-filter-chip-row] [name=chip][value=open]');
    await expectTape(open, 'inactive', theme);
    await expect(open).toHaveCSS('color', theme === 'dark' ? 'rgb(229, 229, 229)' : 'rgb(255, 255, 255)');
    if (theme === 'dark') {
      await expect.poll(() => open.evaluate(el => getComputedStyle(el, '::after').filter))
        .toMatch(/brightness\(0\.22\)/);
    }
    await open.click();
    await expectTape(open, 'open', theme);
    await expect(open).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect.poll(() => open.evaluate(el => getComputedStyle(el, '::after').filter)).toBe('none');
    await open.click();
    await toolbar.locator('label').click();
    const input = page.getByRole('searchbox');
    await expect(input).toBeFocused();
    await input.fill('pizza');
    const results = page.locator('[data-map-search-suggestions]');
    await expect(results).toHaveCSS('background-image', /hero-paper/);
    for (const width of isMobile ? [421, 320] : [1440]) {
      await page.setViewportSize({ width, height: 804 });
      await expect.poll(async () => {
        const bar = await toolbar.boundingBox();
        const menu = await page.locator('[data-map-burger]').boundingBox();
        const sheet = await results.boundingBox();
        return !!bar && !!menu && !!sheet && menu.x - bar.x - bar.width >= 6 &&
          Math.abs(sheet.width - bar.width) < 1;
      }).toBe(true);
    }
  });
}

test('Fast Food, Charlottenburg and under €10 leave the entire open filter visible', async ({ page, isMobile }) => {
  await page.goto('/map?cat=fast-food&bezirk=charlottenburg&price=u10');
  const row = page.locator('[data-filter-chip-row]');
  const price = row.locator('[value=price]');
  const clear = row.getByRole('button', { name: /: Preis$/ });
  await expect(price).toHaveText('<10 €');
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 375, 410, 421] : [1440]) {
    await page.setViewportSize({ width, height: 804 });
    await expect.poll(() => row.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const last = el.querySelector('[value=open]')!.getBoundingClientRect();
      const first = el.firstElementChild!.getBoundingClientRect();
      const resets = [...el.querySelectorAll('button[type=button]')];
      return last.right <= bounds.right && first.left >= bounds.left && last.top === first.top &&
        el.scrollWidth <= el.clientWidth && resets.length === 3 && resets.every(reset => {
          const label = reset.previousElementSibling!.querySelector('span')!.getBoundingClientRect();
          const icon = reset.querySelector('svg')!.getBoundingClientRect();
          const target = reset.getBoundingClientRect();
          const gap = icon.left - label.right;
          return gap >= 5 && gap <= 10 && target.width >= 24 && target.height >= 40 && target.left >= label.right;
        });
    })).toBe(true);
    if (isMobile) await expect(clear).toHaveCSS('height', '44px');
  }
  await row.locator('[value=open]').click();
  await expect(row.locator('[value=open]')).toHaveAttribute('aria-pressed', 'true');
  await clear.click();
  await expect(clear).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Charlottenburg', exact: true })).toBeVisible();
  await expect(row.locator('[value=category]')).toHaveText(/Fast Food/i);
});

test('category packs select a spot filter and reset to all', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 441, height: 804 });
  await page.goto('/map');
  const chip = page.locator('[data-filter-chip-row] button[value=category]');
  const grid = page.locator('[data-filter-grid="category"]');
  await chip.click();
  await expect(grid).toHaveRole(isMobile ? 'dialog' : 'group');
  await expect(grid).toHaveCSS('background-image', 'none');
  await expect(grid).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(grid.getByRole('button', { name: 'Alle', exact: true }).locator('svg')).toHaveCount(0);
  await expect(grid.locator('[class*="hitCount"]')).toHaveCount(0);
  const pizza = grid.getByRole('button', { name: 'Pizza', exact: true });
  await expect(pizza).toBeInViewport({ ratio: 1 });
  await expect.poll(() => pizza.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await pizza.click();
  await expect(grid).toHaveCount(0);
  await expect(chip).toHaveText(/Pizza/i);
  await chip.click();
  await expect(pizza).toHaveAttribute('aria-current', 'true');
  await expect(pizza).toBeFocused();
  await grid.getByRole('button', { name: 'Alle', exact: true }).click();
  await expect(chip).toHaveText(/Kategorie/i);
  await expect(grid).toHaveCount(0);
});

for (const [filter, name, value] of [
  ['bezirk', 'Kreuzberg', 'kreuzberg'],
  ['price', '20–40 €', '20'],
] as const) {
  test(`illustrated ${filter} grid selects, restores focus and resets`, async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 441, height: 804 });
    await page.goto('/map');
    const chip = page.locator(`[data-filter-chip-row] button[value="${filter}"]`);
    const grid = page.locator(`[data-filter-grid="${filter}"]`);
    await chip.click();
    await expect(grid).toHaveRole(isMobile ? 'dialog' : 'group');
    const option = grid.getByRole('button', {
      name: filter === 'bezirk' ? /^Kreuzberg \d+ Spots?$/ : name, exact: true,
    });
    const all = grid.getByRole('button', { name: filter === 'bezirk' ? /^Alle \d+$/ : 'Alle', exact: true });
    await expect(option).toBeInViewport({ ratio: 1 });
    await expect(all.locator('svg')).toHaveCount(0);
    if (filter === 'bezirk') {
      await expect(option.locator('use')).toHaveAttribute('href', '/district-icons.svg#kreuzberg');
      const expected = await option.locator('[class*="hitCount"]').innerText();
      expect(expected).toMatch(/^\d+ Spots?$/);
      await expect(option).toHaveAccessibleName(`${name} ${expected}`);
      const areas = grid.locator('[data-illustrated] svg');
      await expect.poll(() => areas.evaluateAll(elements =>
        elements.length > 0 && elements.every(el => {
          const shape = el.querySelector('use:only-child');
          return shape && shape.getBoundingClientRect().width > 0;
        })
      )).toBe(true);
    } else {
      await expect(grid.locator('img')).toHaveCount(0);
      await expect(grid.locator('[class*="hitCount"]')).toHaveCount(0);
      const symbols = grid.locator('[data-illustrated] [aria-hidden="true"]');
      await expect(symbols).toHaveText(['€', '€€', '€€€', '€€€€', '€€€€€']);
      expect(await symbols.evaluateAll(els => els.every(el =>
        el.getBoundingClientRect().width <= el.parentElement!.getBoundingClientRect().width
      ))).toBe(true);
    }
    await option.click();
    await expect(page.locator('[data-sheet-content] > [data-list-row]:first-child')).toBeVisible();
    await expect(grid).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.get(filter)).toBe(value);
    await chip.click();
    await expect(option).toHaveAttribute('aria-current', 'true');
    await expect(option).toBeFocused();
    await all.click();
    await expect(grid).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.has(filter)).toBe(false);
  });
}

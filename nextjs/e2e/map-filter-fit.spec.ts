import type { Locator } from '@playwright/test';
import { expect, test } from './test';

async function expectFilterColor(control: Locator, state: 'inactive' | 'open' | 'selected', theme = 'light') {
  const inactive = theme === 'light' ? 'rgb(21, 18, 14)' : 'rgb(255, 255, 255)';
  const active = state === 'open' ? 'rgb(18, 106, 67)' : 'rgb(168, 43, 46)';
  await expect.poll(() => control.evaluate(el => getComputedStyle(el, '::before').backgroundColor))
    .toBe(state === 'inactive' ? inactive : active);
}

test('a long district keeps the filters on one readable line, including on 417px phones', async ({ page, isMobile }) => {
  await page.goto('/map?bezirk=prenzlauer-berg');
  const row = page.locator('[data-filter-chip-row]');
  await expect(row.locator('[value=bezirk]')).toHaveText('Prenzlauer Berg');
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 390, 411, 417, 430] : [1440]) {
    await page.setViewportSize({ width, height: 804 });
    await expect.poll(() => row.evaluate(el => {
      const firstTop = el.firstElementChild!.getBoundingClientRect().top;
      return [...el.children].every(child => child.getBoundingClientRect().top === firstTop) &&
        [...el.querySelectorAll('button[name=chip]')].every(button => parseFloat(getComputedStyle(button).fontSize) >= 11);
    })).toBe(true);
  }
  await row.locator('[value=open]').click();
  await expect(page.locator('[data-filter-grid=open]')).toBeVisible();
});

test('district names and counts keep every illustrated row at the same height', async ({ page, isMobile }) => {
  await page.goto('/map?bezirk=prenzlauer-berg');
  await page.locator('[data-filter-chip-row] button[value=bezirk]').click();
  const options = page.locator('[data-filter-grid=bezirk] [data-illustrated]');
  await expect(options.filter({ hasText: 'Prenzlauer Berg' })).toHaveAttribute('aria-current', 'true');
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 375, 390, 417, 430] : [1024, 1440]) {
    await page.setViewportSize({ width, height: 804 });
    await expect.poll(() => options.evaluateAll(items => {
      const labels = items.map(item => item.lastElementChild!);
      return new Set(labels.map(label => label.clientHeight)).size === 1 &&
        labels.every(label => label.scrollWidth <= label.clientWidth);
    })).toBe(true);
  }
});

test('Charlottenburg stays on one line in the list and the spot detail', async ({ page, isMobile }) => {
  await page.goto('/map?bezirk=charlottenburg');
  const row = page.locator('[data-list-slug]').first();
  for (const target of [row, page.locator('[data-detail-hero]')]) {
    const district = target.locator('[data-fact=district] > span');
    await expect(district).toHaveText('Charlottenburg');
    await page.evaluate(() => document.fonts.ready);
    for (const width of isMobile ? [320, 390, 417] : [1024, 1440]) {
      await page.setViewportSize({ width, height: 804 });
      await expect.poll(() => district.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const cuisine = el.closest('[data-spot-facts]')!.querySelector('[data-fact=cuisine]')!;
        return range.getClientRects().length === 1 &&
          range.getBoundingClientRect().right < cuisine.getBoundingClientRect().left;
      })).toBe(true);
    }
    if (target === row) await row.locator('button').first().click();
  }
});

test('all filters fit without swiping, including with location and saved spots', async ({ page, context, isMobile }) => {
  await context.setGeolocation({ latitude: 52.5282, longitude: 13.4024 });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => localStorage.setItem('eatthis:map-location-welcome', '1'));
  const row = page.locator('[data-filter-chip-row]');
  for (const saved of [false, true]) {
    await page.goto('/map?cat=must-eats&bezirk=prenzlauer-berg' + (saved ? '&saved=1&open=1' : ''));
    if (!saved) {
      await expect(page.locator('[data-list-row] [data-spot-distance]').first()).toBeVisible();
      await expect(row.locator('[name=chip]')).toHaveCount(4);
    }
    await page.evaluate(() => document.fonts.ready);
    for (const width of isMobile ? [320, 375, 393, 417] : [1024, 1440]) {
      await page.setViewportSize({ width, height: 804 });
      await expect.poll(() => row.evaluate(el =>
        el.scrollWidth <= el.clientWidth &&
        new Set([...el.children].map(c => c.getBoundingClientRect().top)).size === 1
      )).toBe(true);
      await expect(row.locator('[data-open-filter]')).toBeInViewport({ ratio: 1 });
    }
    if (saved) {
      await page.locator('[data-clear-saved]').click();
      await expect.poll(() => new URL(page.url()).searchParams.has('saved')).toBe(false);
    }
    await row.locator('[value=open]').click();
    await expect(page.locator('[data-filter-grid=open]')).toBeVisible();
  }
});

test('spot and heart lose their keyboard frames on touch or click and regain them on Tab', async ({ page, isMobile }) => {
  await page.goto('/map?bezirk=charlottenburg');
  const row = page.locator('[data-list-row]').first();
  const spot = row.locator('button').first();
  const heart = row.locator('[data-list-heart]');
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  await spot.focus();
  await page.keyboard.press('Tab');
  await expect(heart).toBeFocused();
  await expect(heart).toHaveCSS('outline-style', 'solid');
  await heart.dispatchEvent('pointerdown', { pointerType: isMobile ? 'touch' : 'mouse' });
  await expect(heart).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Shift+Tab');
  await expect(spot).toBeFocused();
  const frame = () => spot.evaluate(el => getComputedStyle(el, '::after').content);
  await expect.poll(frame).not.toBe('none');
  await spot.dispatchEvent('pointerdown', { pointerType: isMobile ? 'touch' : 'mouse' });
  await expect.poll(frame).toBe('none');
  await expect(spot).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await expect(heart).toHaveCSS('outline-style', 'solid');
});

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
        return chips.every(box => Math.abs(box.top - chips[0].top) < 1 && box.width <= el.clientWidth) &&
          el.scrollWidth <= el.clientWidth &&
          [...el.querySelectorAll('button')].every(button => button.getBoundingClientRect().width >= 24);
      })).toBe(true);
      await expect.poll(() => row.locator('[class*="filterChipLabel"]').evaluateAll(labels =>
        labels.length === 4 && labels.every(label => {
          const style = getComputedStyle(label);
          return parseFloat(style.fontSize) >= 11 && style.textOverflow !== 'ellipsis' && label.scrollWidth <= label.clientWidth + 1 && label.scrollHeight <= label.clientHeight + 1;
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
    const open = row.getByRole('button', { name: locale === 'en' ? 'Open' : 'Geöffnet', exact: true });
    const clearOpen = row.getByRole('button', { name: /: (Open|Geöffnet)$/ });
    await open.scrollIntoViewIfNeeded();
    await expect(clearOpen).toBeVisible();
    await expect(open).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expectFilterColor(open.locator('..'), 'open');
    await clearOpen.click();
    await page.mouse.move(0, 0);
    await expect(clearOpen).toHaveCount(0);
    await expect(open).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expectFilterColor(open.locator('..'), 'inactive');
    await open.click();
    await page.locator('[data-filter-grid=open]').getByText(locale === 'en' ? 'Open now' : 'Jetzt geöffnet').click();
    await expect(clearOpen).toBeVisible();
    await district.scrollIntoViewIfNeeded();
    await district.click();
    await expect(district).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(district).toHaveAttribute('aria-expanded', 'false');
    await expect(district).toBeFocused();
    await expectFilterColor(district.locator('..'), 'selected');
    await clearDistrict.click();
    await expect(row.getByRole('button', { name: locale === 'en' ? 'District' : 'Bezirk', exact: true })).toBeVisible();
    await expect(clearOpen).toBeVisible();
    const reset = page.locator('[data-reset-filters]');
    await expect(reset).toHaveText(locale === 'de' ? 'Zurücksetzen' : 'Reset filters');
    await reset.click();
    await expect(reset).toBeHidden();
    await expect(clearOpen).toHaveCount(0);
    await expect(row.locator('[value=category]')).toBeFocused();
    await expect.poll(() => new URL(page.url()).search).toBe('');
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`search clears the menu and filters follow the palette (${theme})`, async ({ page, isMobile }) => {
    await page.addInitScript(value => localStorage.setItem('et-theme', value), theme);
    await page.goto('/map');
    const toolbar = page.getByRole('search');
    if (theme === 'light') {
      await expect(toolbar).toHaveCSS('background-image', 'none');
      await expect(page.locator('[data-map-burger]')).toHaveCSS('background-image', 'none');
    }
    const open = page.locator('[data-filter-chip-row] [name=chip][value=open]');
    await expectFilterColor(open.locator('..'), 'inactive', theme);
    await expect(open).toHaveCSS('color', theme === 'dark' ? 'rgb(21, 18, 14)' : 'rgb(255, 255, 255)');
    await open.click();
    await expectFilterColor(open.locator('..'), 'open', theme);
    await expect(open).toHaveCSS('color', 'rgb(255, 255, 255)');
    await page.locator('[data-filter-grid=open]').getByText('Alle', { exact: true }).click();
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
        if (!bar || !menu || !sheet || menu.x - bar.x - bar.width < 6) return false;
        return isMobile
          ? sheet.y >= menu.y + menu.height && sheet.x === 14 && sheet.width === width - 28
          : Math.abs(sheet.width - bar.width) < 1;
      }).toBe(true);
    }
  });
}

test('Fast Food, Charlottenburg and under €10 keep the open filter and reset controls reachable', async ({ page, isMobile }) => {
  await page.goto('/map?cat=fast-food&bezirk=charlottenburg&price=u10');
  const row = page.locator('[data-filter-chip-row]');
  const price = row.locator('[value=price]');
  const clear = row.getByRole('button', { name: /: Preis$/ });
  await expect(price).toHaveText('<10 €');
  await expect(page.locator('[data-opening-map]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  for (const width of isMobile ? [320, 375, 410, 421] : [1440]) {
    await page.setViewportSize({ width, height: 804 });
    await expect.poll(() => row.evaluate(el => {
      const last = el.querySelector('[data-open-filter]')!.getBoundingClientRect();
      const first = el.firstElementChild!.getBoundingClientRect();
      const resets = [...el.querySelectorAll('button[type=button]')];
      return last.top === first.top && resets.length === 3 && resets.every(reset => {
        const label = reset.previousElementSibling!.querySelector('span')!.getBoundingClientRect();
        const icon = reset.querySelector('svg')!.getBoundingClientRect();
        const target = reset.getBoundingClientRect();
        const gap = icon.left - label.right;
        return gap >= 5 && gap <= 10 && target.width >= 24 && target.height >= 40 && target.left >= label.right;
      });
    })).toBe(true);
    await expect(row.locator('[data-open-filter]')).toBeInViewport({ ratio: 1 });
    await expect(row.locator('[value=category]').locator('..')).toBeInViewport({ ratio: 1 });
    if (isMobile) await expect(clear).toHaveCSS('height', '44px');
  }
  await row.locator('[value=open]').click();
  await page.locator('[data-filter-grid=open]').getByText('Jetzt geöffnet').click();
  await expect(row.getByRole('button', { name: /: Geöffnet$/ })).toBeVisible();
  await clear.click();
  await expect(clear).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Charlottenburg', exact: true })).toBeVisible();
  await expect(row.locator('[value=category]')).toHaveText(/Fast Food/i);
  await row.getByRole('button', { name: /: Kategorie$/ }).click();
  for (const width of isMobile ? [320, 360, 380, 390] : [1440]) {
    await page.setViewportSize({ width, height: 804 });
    await expect.poll(() => row.evaluate(el =>
      el.firstElementChild!.getBoundingClientRect().top === el.lastElementChild!.getBoundingClientRect().top
    )).toBe(true);
  }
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
  await expect(grid.getByRole('button', { name: /^Alle \d+$/ }).locator('svg')).toHaveCount(0);
  await expect(grid.locator('[data-option=must-eats] [data-option-count]')).toHaveText(/^\d+$/);
  const pizza = grid.getByRole('button', { name: /^Pizza \d+ Spots?$/ });
  await expect(pizza).toBeInViewport({ ratio: 1 });
  await expect.poll(() => pizza.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await pizza.click();
  await expect(grid).toHaveCount(0);
  await expect(chip).toHaveText(/Pizza/i);
  await chip.click();
  await expect(pizza).toHaveAttribute('aria-current', 'true');
  await expect(pizza).toBeFocused();
  await grid.getByRole('button', { name: /^Alle \d+$/ }).click();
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
      name: filter === 'bezirk' ? /^Kreuzberg \d+ Spots?$/ : /^20–40 € \d+ Spots?$/,
    });
    const all = grid.getByRole('button', { name: /^Alle \d+$/ });
    await expect(option).toBeInViewport({ ratio: 1 });
    await expect(all.locator('svg')).toHaveCount(0);
    const expected = await option.locator('[data-option-count]').innerText();
    expect(expected).toMatch(/^\d+$/);
    await expect(option).toHaveAccessibleName(`${name} ${expected} ${expected === '1' ? 'Spot' : 'Spots'}`);
    if (filter === 'bezirk') {
      await expect(option.locator('use')).toHaveAttribute('href', '/district-icons.svg#kreuzberg');
      const areas = grid.locator('[data-illustrated] svg');
      await expect.poll(() => areas.evaluateAll(elements =>
        elements.length > 0 && elements.every(el => {
          const shape = el.querySelector('use:only-child');
          return shape && shape.getBoundingClientRect().width > 0;
        })
      )).toBe(true);
    } else {
      await expect(grid.locator('img')).toHaveCount(0);
      const symbols = grid.locator('[data-illustrated] [aria-hidden="true"]');
      await expect(symbols).toHaveText(['€', '€€', '€€€', '€€€€', '€€€€€']);
      expect(await symbols.evaluateAll(els => els.every(el =>
        el.getBoundingClientRect().width <= el.parentElement!.getBoundingClientRect().width
      ))).toBe(true);
    }
    await option.click();
    await expect(page.locator('[data-sheet-content] > [data-list-row]:first-child')).toBeVisible();
    await expect(grid).toHaveCount(0);
    await expect(chip).toBeFocused();
    await expect.poll(() => new URL(page.url()).searchParams.get(filter)).toBe(value);
    await chip.click();
    await expect(option).toHaveAttribute('aria-current', 'true');
    await expect(option).toBeFocused();
    await all.click();
    await expect(grid).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.has(filter)).toBe(false);
  });
}

test('reset preserves the search and saved list on a filtered deep link', async ({ page }) => {
  await page.goto('/map?q=Pizza&saved=1&price=20&open=1');
  const reset = page.locator('[data-reset-filters]');
  await expect(reset).toBeVisible();
  await reset.click();
  await expect(reset).toBeHidden();
  await expect(page.getByRole('searchbox')).toHaveValue('Pizza');
  await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ q: 'Pizza', saved: '1' });
});

test('all filter counts share the small district style without parentheses and fit the grid', async ({ page, isMobile }) => {
  await page.goto('/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  for (const filter of ['category', 'price', 'bezirk', 'open']) {
    await page.locator(`[data-filter-chip-row] button[value="${filter}"]`).click();
    const grid = page.locator(`[data-filter-grid="${filter}"]`);
    await expect(grid).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of isMobile ? [320, 375, 390] : [1024, 1440]) {
      await page.setViewportSize({ width, height: 812 });
      const countStyles = await grid.locator('[data-option-count]').evaluateAll(counts =>
        [...new Set(counts.map(count => [
          getComputedStyle(count).fontSize,
          getComputedStyle(count, '::before').content,
          getComputedStyle(count, '::after').content,
        ].join(' ')))]
      );
      expect(countStyles).toEqual(['10px none none']);
      await expect.poll(() => grid.locator('[data-illustrated]').evaluateAll((buttons, price) => {
        return buttons.filter(button => {
          const count = button.querySelector('[data-option-count]')!;
          const label = count.previousElementSibling!;
          return button.scrollWidth > button.clientWidth ||
            (price && label.getClientRects().length > 1) ||
            (!button.matches(':disabled') && count.getBoundingClientRect().right > button.getBoundingClientRect().right + 1);
        }).map(el => el.getAttribute('data-option'));
      }, filter === 'price')).toEqual([]);
    }
    await page.keyboard.press('Escape');
    await expect(grid).toHaveCount(0);
  }
});

test('narrow landscape keeps picker labels, counts and the time field inside their columns', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Landscape phone rail');
  await page.setViewportSize({ width: 600, height: 360 });
  await page.goto('/map');
  await expect(page.locator('[data-spot-pin]').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const filter of ['category', 'bezirk', 'price', 'open']) {
    await page.locator(`[data-filter-chip-row] button[value="${filter}"]`).click();
    const grid = page.locator(`[data-filter-grid="${filter}"]`);
    await expect(grid).toBeVisible();
    if (filter === 'open') {
      await grid.getByText('Morgen').click();
      const time = grid.getByLabel('Berliner Zeit');
      expect((await time.boundingBox())!.width).toBeGreaterThanOrEqual(140);
    }
    const overflow = await grid.locator('button, form, input, label').evaluateAll(elements =>
      elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)
    );
    expect(overflow).toEqual([]);
    await grid.getByRole('button', { name: 'Filter schließen' }).click();
    await expect(grid).toHaveCount(0);
  }
});

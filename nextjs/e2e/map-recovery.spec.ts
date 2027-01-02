import AxeBuilder from '@axe-core/playwright';
import { enableDataSaver, expect, test } from './test';

test('retries the selected spot in place and returns to its filtered row', async ({ page }) => {
  await page.goto('/map?q=Onigiri');
  // A fast phone may already have handed off to streets at window.load.
  // Wait for the actual filtered pin on the interactive surface.
  const pin = page.getByRole('button', { name: 'OKA Onigiri', exact: true }).and(page.locator('[data-spot-pin]'));
  await expect(pin.first()).toBeVisible();
  const row = page.locator('[data-list-row]').filter({ hasText: 'OKA Onigiri' });
  await expect(row).toBeVisible();
  const chunks = '**/_next/static/chunks/**';
  await page.route(chunks, route => route.abort('internetdisconnected'));
  await row.getByRole('button').first().press('Enter');
  const retry = page.getByRole('button', { name: 'Spotdetails erneut laden' });
  await expect(retry).toBeVisible();
  // A filter can already have promoted the working overview to vector streets.
  await expect(page.locator('[data-overview-map], .maplibregl-map').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'OKA Onigiri', exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('q')).toBe('Onigiri');
  await page.unroute(chunks);
  await retry.click();
  const detail = page.locator('[data-detail-root=restaurant]');
  await expect(detail.getByRole('heading', { name: 'OKA Onigiri', exact: true })).toBeVisible();
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toHaveAttribute('aria-label', 'OKA Onigiri');
  await page.locator('[data-map-back][aria-label="Details schließen und zurück zur Liste"]').click();
  await expect(row).toBeInViewport();
  expect(new URL(page.url()).searchParams.get('q')).toBe('Onigiri');
});

test('recovers the detail and streets when the connection returns after an offline pin tap', async ({ page, context, isMobile }) => {
  // Keep the overview interactive until the test injects the failure.
  // Otherwise the automatic street handover may already have loaded the CSS.
  await page.addInitScript(enableDataSaver);
  await page.goto('/map');
  const pin = page.locator('[data-overview-map] [data-spot-pin][aria-label="OKA Onigiri"]');
  await expect(pin).toBeVisible();
  await context.setOffline(true);
  await pin.press('Enter');
  await expect(page.locator('[data-spot-preview] strong')).toHaveText('OKA Onigiri');
  await page.locator('[data-preview-open]').press('Enter');
  const retry = page.getByRole('button', { name: 'Spotdetails erneut laden' });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /Straßendetails nicht verfügbar|Kartendarstellung konnte nicht geladen/ })).toHaveCount(1);
  await context.setOffline(false);
  await expect(page.locator('[data-detail-root=restaurant] h2')).toHaveText('OKA Onigiri');
  await expect(page.locator('.maplibregl-canvas')).toHaveCSS('position', 'absolute');
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/_next/static/css/"]')]
      .every(link => link.sheet !== null))).toBe(true);
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toHaveAttribute('aria-label', 'OKA Onigiri');
  if (isMobile) {
    await expect.poll(() => page.evaluate(() => {
      const pin = document.querySelector('.maplibregl-marker [aria-pressed=true]');
      const sheet = document.querySelector('[data-map-sheet]');
      if (!pin || !sheet) return Infinity;
      return Math.abs(pin.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top * 0.6);
    })).toBeLessThan(18);
  }
});

test('reloads a failed stylesheet without reopening the spot', async ({ page }) => {
  // Keep the overview interactive until the test injects the failure.
  // Otherwise the automatic street handover may already have loaded the CSS.
  await page.addInitScript(enableDataSaver);
  await page.goto('/map');
  const pin = page.locator('[data-overview-map] [data-spot-pin][aria-label="OKA Onigiri"]');
  await expect(pin).toBeVisible();
  const css = '**/_next/static/css/**';
  await page.route(css, route => route.abort());
  await pin.press('Enter');
  await expect(page.locator('[data-spot-preview] strong')).toHaveText('OKA Onigiri');
  await page.locator('[data-preview-open]').press('Enter');
  const notice = page.getByRole('status').filter({ hasText: /Straßendetails nicht verfügbar|Kartendarstellung konnte nicht geladen/ });
  await expect(notice).toHaveCount(1);
  await page.unroute(css);
  await expect(notice).toHaveCount(0);
  await expect(page.locator('[data-detail-root=restaurant] h2')).toHaveText('OKA Onigiri');
  await expect(page.locator('.maplibregl-canvas')).toHaveCSS('position', 'absolute');
});

test('retries the vector source while keeping the open spot', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/planet**', route => route.abort());
  await page.goto('/map?r=oka-onigiri');
  const notice = page.getByRole('status').filter({ hasText: 'Straßendetails nicht verfügbar.' });
  await expect(notice).toHaveCount(1);
  await expect(page.locator('[data-detail-root] h2')).toHaveText('OKA Onigiri');
  await page.unroute('https://tiles.openfreemap.org/planet**');
  const streets = page.waitForResponse(response => response.ok() &&
    (/\/basemap\/streets\/\d+-\d+\.pbf\.gz$/.test(new URL(response.url()).pathname) ||
      response.url().includes('/planet/')));
  await streets;
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.maplibregl-marker [aria-pressed=true]')).toHaveAttribute('aria-label', 'OKA Onigiri');
});

test('React menu and search work while Leaflet and its styles are still pending', async ({ page }) => {
  // The direct phone path can open streets without requesting Leaflet.
  await page.addInitScript(enableDataSaver);
  const pending = new Set<string>();
  const release = Promise.withResolvers<void>();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  // Match the library and styles even if a future build splits them differently.
  await page.route(/\/_next\/static\/(chunks|css)\/[^/]+\.(js|css)(\?|$)/, async route => {
    const response = await route.fetch();
    const text = await response.text();
    const leaflet = text.includes('leaflet-proxy leaflet-zoom-animated');
    const styles = text.includes('.leaflet-pane');
    if (leaflet) pending.add('library');
    if (styles) pending.add('styles');
    if (leaflet || styles) await release.promise;
    await route.fulfill({ response });
  });

  const input = page.getByRole('searchbox');
  const suggestions = page.locator('[data-map-search-suggestions]');
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await expect.poll(() => pending.size).toBe(2);
    await page.waitForFunction(() => !window.finishEarlyMenu);
    await expect(page.locator('[data-opening-plane]')).toBeVisible();
    await expect(page.locator('.leaflet-container')).toHaveCount(0);

    const trigger = page.locator('[data-map-burger]:visible, #burgerBtn:visible').first();
    await trigger.click();
    const menu = page.getByRole('dialog', { name: 'Navigation' });
    await menu.getByRole('button', { name: 'Dunkel' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await page.getByRole('search').locator('label').click();
    await input.fill('Piz');
    // React renders outside the temporary server suggestion slot.
    await expect(suggestions.getByRole('button').first()).toBeVisible();
    await expect(page.locator('[data-first-suggestions]')).toBeEmpty();
    await input.press('ArrowDown');
    await expect(suggestions.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(input).toBeFocused();
  } finally {
    release.resolve();
  }
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.locator('.leaflet-map-pane')).toHaveCSS('position', 'absolute');
  await expect(input).toHaveValue('Piz');
  await expect(input).toBeFocused();
  await expect(suggestions.getByRole('button').first()).toBeVisible();
  expect(errors).toEqual([]);
});

for (const english of [false, true]) {
  test('search suggestions support keyboard navigation ' + (english ? 'EN' : 'DE'), async ({ page }) => {
    await page.emulateMedia({ reducedMotion: english ? 'reduce' : 'no-preference' });
    if (test.info().project.name === 'mobile') await page.setViewportSize({ width: 360, height: 740 });
    await page.goto((english ? '/en' : '') + '/map');
    await page.getByRole('search').locator('label').click();
    const input = page.getByRole('searchbox');
    await input.fill('Piz');
    const sheet = page.locator('[data-map-search-suggestions]');
    const choices = sheet.getByRole('button');
    await expect(choices.first()).toBeVisible();
    // The early search and React share a selector. Start axe after the
    // permanent list has taken over so its target survives the whole scan.
    await expect(page.locator('[data-first-suggestions]')).toBeEmpty();
    await expect(input).toHaveValue('Piz');
    await expect(choices.first()).toBeVisible();
    const scan = await new AxeBuilder({ page }).include('[data-map-search-suggestions]').withRules(['nested-interactive']).analyze();
    expect(scan.violations).toEqual([]);
    await input.press('ArrowDown');
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(choices.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(input).toBeFocused();
    await expect(sheet).toHaveCount(0);
    await input.fill('Pizz');
    await input.press('ArrowUp');
    await expect(choices.last()).toBeFocused();
    // Tab can leave the suggestions using the browser's native focus order.
    await page.keyboard.press('Tab');
    await expect(sheet).toHaveCount(0);
    await input.fill('AERA');
    await expect(choices.first()).toContainText('AERA');
    await expect(choices.nth(1)).toContainText('AERA');
    await expect(choices.filter({ hasText: /arabic|arabisch/i })).toHaveCount(0);
    await input.press('ArrowDown');
    await expect(choices.first()).toBeFocused();
    await page.screenshot({ path: `/tmp/et-kartenfeedback-after-${test.info().project.name}-${english ? 'en' : 'de'}-search.png` });
    await page.keyboard.press('Escape');
    await input.fill('Brammibals');
    await expect(choices.first()).toBeVisible();
    await input.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-detail-root=restaurant] h2')).toContainText('Brammibal');
  });
}

test('restores typed suggestions after a detail and keeps submitted filters separate', async ({ page }) => {
  await page.goto('/map?q=Kreuzberg');
  const input = page.getByRole('searchbox');
  const options = page.locator('[data-map-search-suggestions]');
  const choice = options.getByRole('button').filter({ hasText: /AKKURAT/i }).first();
  const detail = page.locator('[data-detail-root="restaurant"]');
  await expect(input).toHaveValue('Kreuzberg');
  await input.fill('aKku');
  await expect(choice).toBeVisible();
  const results = await options.innerText();
  await choice.click();
  await expect(detail).toBeVisible();
  await expect(options).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]r=/);
  await page.goBack();
  await expect(detail).toHaveCount(0);
  await expect(input).toHaveValue('aKku');
  await expect(options).toHaveText(results, { useInnerText: true });
  await expect(page).toHaveURL(/map[?]q=Kreuzberg$/);
  await page.getByRole('button', { name: 'Suche zurücksetzen' }).click();
  await expect(options).toHaveCount(0);
  await expect(input).toHaveValue('');
  await expect(page).toHaveURL(/\/map$/);
});

test('browser back from a Must Eat returns to its spot before restoring the search', async ({ page }) => {
  await page.goto('/map');
  await page.getByRole('search').locator('label').click();
  const input = page.getByRole('searchbox');
  const suggestions = page.locator('[data-map-search-suggestions]');
  const spot = page.locator('[data-restaurant-panel]');
  const card = page.locator('[data-detail-root="must-eat"]');
  await input.fill('GaZz');
  const choice = suggestions.getByRole('button').filter({ hasText: /Gazzo/i }).first();
  await expect(choice).toBeVisible();
  const results = await suggestions.innerText();
  await choice.click();
  await expect(page).toHaveURL(/[?&]r=gazzo/);
  const spotUrl = page.url();
  await spot.locator('[data-spot-cards] li button').first().click();
  await expect(card).toBeVisible();
  await expect(page).toHaveURL(/[?&]me=/);
  const cardUrl = page.url();

  await page.goBack();
  await expect(page).toHaveURL(spotUrl);
  await expect(spot).toHaveAccessibleName('Gazzo');
  await expect(suggestions).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/map$/);
  await expect(input).toHaveValue('GaZz');
  await expect(suggestions).toHaveText(results, { useInnerText: true });

  // Swipe to other restaurants. The X still belongs to the opening spot.
  await choice.click();
  await spot.locator('[data-spot-cards] li button').first().click();
  await expect(page).toHaveURL(cardUrl);
  const stack = card.locator('[data-detail-hero] [role=group]');
  for (let i = 1; i <= 3; i++) {
    const before = page.url();
    const touch = { pointerType: 'touch', isPrimary: true, pointerId: i, clientY: 220 };
    await stack.dispatchEvent('pointerdown', { ...touch, clientX: 260, buttons: 1 });
    await stack.dispatchEvent('pointermove', { ...touch, clientX: 140, buttons: 1 });
    await stack.dispatchEvent('pointerup', { ...touch, clientX: 80, buttons: 0 });
    await expect(page).not.toHaveURL(before);
  }
  await expect(card).not.toHaveAttribute('aria-label', /Gazzo/i);
  await expect(card.locator('[data-detail-pager] p').last()).toHaveText(/^\d+ \/ \d+$/);
  await expect(card.locator('[data-detail-hero] img').last()).toBeInViewport({ ratio: .85 });
  const pagedUrl = page.url();
  await page.goBack();
  await expect(spot).toHaveAccessibleName('Gazzo');
  await page.goForward();
  await expect(page).toHaveURL(pagedUrl);
  await card.getByRole('button', { name: 'Zurück zu Gazzo', exact: true }).click();
  await expect(page).toHaveURL(spotUrl);
  await expect(spot).toHaveAccessibleName('Gazzo');
  await page.locator('[data-map-back][aria-label="Details schließen und zurück zur Suche"]').click();
  await expect(page).toHaveURL(/\/map$/);
  await expect(input).toHaveValue('GaZz');
  await expect(suggestions).toHaveText(results, { useInnerText: true });
});

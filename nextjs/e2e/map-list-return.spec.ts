import { expect, test } from './test';

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`map detail returns to its row through history and the list button (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    // A row activated while the controller is downloading must keep its own
    // history entry and scroll position when the visitor goes back.
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    if (reducedMotion === 'no-preference') {
      await page.route('**/_next/static/chunks/**', async route => {
        await pending;
        await route.continue();
      });
    }
    await page.goto('/map', { waitUntil: 'commit' });
    const row = page.locator('[data-list-row]').nth(4);
    await row.scrollIntoViewIfNeeded();
    const id = await row.getAttribute('data-list-row');
    const button = row.getByRole('button').first();
    try {
      if (reducedMotion === 'reduce') await button.press('Enter');
      else await button.click();
    } finally {
      release();
    }
    const detail = page.locator('[data-detail-root="restaurant"]');
    await expect(detail).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get('r')).toBeTruthy();
    const slug = new URL(page.url()).searchParams.get('r');
    await page.goBack();
    await expect(detail).toHaveCount(0);
    const returned = page.locator(`[data-list-row="${id}"]`);
    await expect(returned).toBeInViewport();
    await page.goForward();
    await expect(detail).toBeVisible();
    expect(new URL(page.url()).searchParams.get('r')).toBe(slug);
    await page.locator('[data-map-back][aria-label="Details schließen und zurück zur Liste"]').click();
    await expect(detail).toHaveCount(0);
    await expect(returned).toBeInViewport();
    expect(errors).toEqual([]);
  });
}

test('phone keeps a list position reached before hydration', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Only the phone list scrolls the window');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  await page.route('**/_next/static/chunks/**', async route => {
    await gate;
    await route.continue();
  });
  const row = page.locator('[data-list-row]').nth(4);
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport();
  } finally {
    resume();
  }
  // A fast phone can hand the list directly to the street map.
  await expect(page.locator('[data-spot-pin]:not([inert] *)').first()).toBeVisible();
  await expect(row).toBeInViewport({ timeout: 3000 });
});

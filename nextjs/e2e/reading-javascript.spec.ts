import { expect, test, type Request } from './test';

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`reading pages leave GSAP unloaded until animation intent (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    const scripts: Promise<string>[] = [];
    const errors: string[] = [];
    // Der Live-Zähler am Herz hält eine Firestore-Verbindung offen.
    // Für GSAP zählt, dass alle Skripte fertig sind und keine weiteren nachladen.
    const pending = new Set<Request>();
    let lastScript = 0;
    page.on('request', request => {
      if (request.resourceType() === 'script') pending.add(request);
    });
    function settle(request: Request) {
      if (pending.delete(request)) lastScript = Date.now();
    }
    page.on('requestfinished', settle);
    page.on('requestfailed', settle);
    async function waitForScripts() {
      const start = Date.now();
      await expect.poll(() => pending.size ? 0 : Date.now() - Math.max(start, lastScript)).toBeGreaterThanOrEqual(500);
    }

    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.request().resourceType() === 'script' && response.url().includes('/_next/static/')) {
        scripts.push(response.text());
      }
    });
    await page.goto('/restaurant/engelbecken');
    await expect(page.locator('h1')).toBeVisible();
    await waitForScripts();
    expect((await Promise.all(scripts)).some(text => text.includes('GSAP target '))).toBe(false);
    scripts.length = 0;
    await page.goto('/news');
    const article = await page.locator('[data-current-issue]').getAttribute('href');
    expect(article).toMatch(/^\/news\/.+/);
    await waitForScripts();
    scripts.length = 0;
    await page.goto(article!);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-article-intro');
    await waitForScripts();
    expect((await Promise.all(scripts)).some(text => text.includes('GSAP target '))).toBe(false);
    // Reading content must render even when optional animation chunks fail.
    await page.route('**/_next/static/**/*.js', route => route.abort());
    await page.goto('/restaurant/engelbecken', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

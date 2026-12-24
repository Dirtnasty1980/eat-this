import { expect, test } from './test';

test('removes extension attributes from individual nodes and large batches before hydration', async ({ page }) => {
  await page.route('**/*.js*', (route) => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const remaining = await page.evaluate(async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const counts = [];
    for (const size of [1, 70]) {
      for (let i = 0; i < size; i++) {
        const node = document.createElement('span');
        node.setAttribute('bis_skin_checked', '1');
        node.appendChild(document.createElement('i')).setAttribute('bis_skin_checked', '1');
        root.append(node);
      }
      await Promise.resolve();
      counts.push(root.querySelectorAll('[bis_skin_checked]').length);
    }
    root.remove();
    return counts;
  });
  expect(remaining).toEqual([0, 0]);
});

// Der Hero vom Server muss derselbe Knoten bleiben, bis React ihn übernommen
// hat: nie doppelt im DOM, nie verschwunden, nie im Browser neu gebaut.
const WATCH_HERO = () => {
  const log = { first: null as Element | null, most: 0, gone: false };
  (window as unknown as { heroLog: typeof log }).heroLog = log;
  new MutationObserver(() => {
    const heroes = document.querySelectorAll('[data-hub-hero]');
    log.most = Math.max(log.most, heroes.length);
    log.first ??= heroes[0] ?? null;
    if (log.first && heroes.length === 0) log.gone = true;
  }).observe(document, { childList: true, subtree: true });
};

// React hängt seinen Fiber an den Knoten, sobald es ihn übernommen hat.
const hasHydratedNode = (nodes: Element[]) =>
  nodes.some(el => Object.keys(el).some(key => key.startsWith('__reactFiber')));

test('the server-rendered home page survives hydration on a slow phone', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Drosselung gibt es nur über das Chrome-Protokoll.');
  await page.addInitScript(WATCH_HERO);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.goto('/', { waitUntil: 'commit' });
  const hero = page.locator('#appPages [data-hub-hero]');
  await expect.poll(() => hero.evaluateAll(hasHydratedNode), { timeout: 30_000 }).toBe(true);
  // Die Anmeldung meldet sich erst kurz nach dem Übernehmen.
  await page.waitForTimeout(1_000);

  const log = await hero.evaluate((current) => {
    const { first, most, gone } = (
      window as unknown as { heroLog: { first: Element | null; most: number; gone: boolean } }
    ).heroLog;
    return { sameNode: first === current, most, gone };
  });
  expect(log).toEqual({ sameNode: true, most: 1, gone: false });
});

test('magazine dates survive hydration without formatting them again on the phone', async ({ page }) => {
  await page.addInitScript(() => {
    const format = Date.prototype.toLocaleDateString;
    Date.prototype.toLocaleDateString = function (...args: Parameters<typeof format>) {
      const options = args[1];
      if (options?.month === 'long' && options.year === 'numeric') {
        performance.mark('client-issue-month');
      }
      return format.apply(this, args);
    };
  });
  await page.goto('/');
  const stack = page.locator('[data-hub-magazine] ol').first();
  await expect.poll(() => stack.evaluateAll(hasHydratedNode)).toBe(true);
  await expect(stack.locator('time').first()).toHaveText(/\S+ \d{4}/);
  expect(await page.evaluate(() => performance.getEntriesByName('client-issue-month').length)).toBe(0);
});

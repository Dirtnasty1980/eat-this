import { expect, test } from './test';

for (const reduced of [false, true]) {
  test(`Remy deals a public card on tap three and changes his pick on tap four (${reduced})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto(reduced ? '/en' : '/');
    const stage = page.locator('[data-hub-fragremy]');
    await stage.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    const face = stage.locator('[data-remy-tap]');
    const tap = () => isMobile ? face.tap() : face.click();
    const pick = stage.getByRole('link');
    await expect.poll(() => stage.locator('[data-expression]').evaluate(el => getComputedStyle(el).transform))
      .toBe(reduced ? 'none' : 'matrix(1, 0, 0, 1, 0, 0)');
    await tap();
    await tap();
    await expect(pick).toHaveCount(0);
    await tap();
    await expect(pick).toHaveAttribute('href', reduced ? /^\/en\/map\?me=/ : /^\/map\?me=/);
    const first = await pick.getAttribute('href');
    await tap();
    await expect(pick).not.toHaveAttribute('href', first!);
    await expect(pick.locator('img')).toBeVisible();
    await expect(stage.locator('[data-fragremy-input]')).toBeEnabled();
  });

  test(`footer reveals its wordmark and supports drag, tap and keyboard (${reduced})`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/');
    const footer = page.locator('#hub-footer');
    await footer.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    const logo = footer.getByRole('heading').locator('img');
    await expect.poll(() => logo.evaluate(el => getComputedStyle(el).transform))
      .toBe(reduced ? 'none' : 'matrix(1, 0, 0, 1, 0, 0)');
    const cards = footer.locator('[data-loose]');
    await expect(cards).toHaveCount(3);
    const card = cards.first();
    if (!reduced) {
      await expect.poll(() => cards.last().evaluate(el => getComputedStyle(el).transform))
        .toBe('matrix(1, 0, 0, 1, 0, 0)');
    }
    const box = (await card.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const dx = page.viewportSize()!.width * .35;
    if (isMobile) {
      const session = await page.context().newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + 50 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      expect((await card.boundingBox())!.x).toBeCloseTo(box.x, 0);
      await page.mouse.move(x + dx, y + 50, { steps: 6 });
      await page.mouse.up();
    }
    const left = async () => (await card.boundingBox())!.x;
    await expect.poll(left).toBeCloseTo(box.x + dx, -1);
    await card.press('ArrowRight');
    await expect.poll(left).toBeGreaterThan(box.x + dx + 5);
    if (isMobile) await card.tap();
    else await card.click();
    await expect.poll(left).toBeCloseTo(box.x, 0);
    await expect(footer.getByRole('navigation')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  });
}

test('footer cards emerge in sequence and tuck back in on reverse scroll', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const cards = page.locator('#hub-footer [data-loose]');
  await expect(cards).toHaveCount(3);
  const positions = () => cards.evaluateAll(nodes => {
    const top = nodes[0].parentElement!.getBoundingClientRect().top;
    return nodes.map(node => node.getBoundingClientRect().top - top);
  });
  const scrollTo = async (fraction: number) => {
    await cards.first().evaluate((el, fraction) => {
      const area = el.parentElement!.getBoundingClientRect();
      const host = document.querySelector<HTMLElement>('.app-pages');
      const root = host && host.scrollHeight > host.clientHeight + 1 ? host : window;
      const start = Math.min(area.height * .85, innerHeight * .52);
      const end = Math.min(el.closest('footer')!.getBoundingClientRect().bottom - area.top - 24, innerHeight * .96);
      const entered = start + fraction * (end - start);
      root.scrollBy({ top: area.top + entered - innerHeight, behavior: 'instant' });
    }, fraction);
  };

  const tucked = () => cards.evaluateAll(nodes => nodes.map(node =>
    getComputedStyle(node).clipPath.endsWith(' 100%)')
  ));
  await scrollTo(-.05);
  await expect.poll(tucked).toEqual([true, true, true]);
  await scrollTo(.15);
  await expect.poll(tucked).toEqual([false, true, true]);
  await scrollTo(.38);
  await expect.poll(tucked).toEqual([false, false, true]);
  await scrollTo(.60);
  await expect.poll(tucked).toEqual([false, false, false]);
  await scrollTo(1.05);
  await expect.poll(() => cards.last().evaluate(el => getComputedStyle(el).transform))
    .toBe('matrix(1, 0, 0, 1, 0, 0)');
  const final = await positions();
  const raised = async () => (await positions()).map((y, i) => Math.abs(y - final[i]) < 3);
  await scrollTo(.82);
  await expect.poll(raised).toEqual([true, true, false]);
  await scrollTo(.55);
  await expect.poll(raised).toEqual([true, false, false]);
  await scrollTo(-.05);
  await expect.poll(tucked).toEqual([true, true, true]);
});

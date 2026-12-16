import { expect, test } from './test';
import AxeBuilder from '@axe-core/playwright';

for (const locale of ['de', 'en'] as const) {
  test(`Must Eats invites visitors to try and browse the cards (${locale})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: locale === 'en' ? 'reduce' : 'no-preference' });
    await page.goto(locale === 'de' ? '/' : '/en');
    const section = page.getByRole('region', { name: 'Must Eats.', exact: true });
    await expect(
      section.getByText(
        locale === 'de'
          ? 'Was solltest du wo unbedingt bestellen? Genau das verraten dir unsere Karten.'
          : 'What should you order, and where? That’s exactly what our cards tell you.',
        { exact: true }
      )
    ).toBeVisible();
    await expect(section.locator('ul')).toHaveAttribute('data-deal-state', 'spread');
    const deck = section.getByRole('list', { name: 'Must Eats', exact: true });
    const mobile = page.viewportSize()!.width < 768;
    // Die Karten werden beim Hereinscrollen ausgeteilt; gemessen wird, wenn
    // sie liegen.
    await deck.scrollIntoViewIfNeeded();
    // Die Karten landen zeitversetzt. Die erste Reihe kann schon bündig
    // sein, während sich die Karte darunter noch seitlich bewegt.
    await expect.poll(() => deck.locator('li:visible').evaluateAll((items) =>
      items.length === 6 && items.every(item => getComputedStyle(item).transform === 'none')
    )).toBe(true);
    // Die ganze Auslage, ohne Seitwärts-Scrollen: am Telefon im Zweierraster.
    const cards = await deck.locator('li:visible').evaluateAll((items) => items.map((item) => {
      const box = item.getBoundingClientRect();
      return { x: box.x, y: box.y, right: box.right };
    }));
    expect(cards).toHaveLength(6);
    expect(Math.abs(cards[0].y - cards[1].y)).toBeLessThan(1);
    const deckRight = await deck.evaluate((element) => element.getBoundingClientRect().right);
    expect(Math.max(...cards.map((card) => card.right))).toBeLessThanOrEqual(deckRight + 1);
    if (mobile) {
      expect(cards[2].y).toBeGreaterThan(cards[0].y);
      expect(Math.abs(cards[0].x - cards[2].x)).toBeLessThan(1);
    }
    const covered = deck
      .locator('li')
      .nth(1)
      .getByRole('button', {
        name:
          locale === 'de'
            ? 'Verdecktes Must Eat — anmelden und aufdecken'
            : 'Face-down Must Eat — sign in to reveal',
        exact: true,
      });
    await expect(covered).toHaveCount(1);
    const bounds = await section.evaluate((element) => ({
      width: element.clientWidth,
      content: element.scrollWidth,
    }));
    expect(bounds.content).toBeLessThanOrEqual(bounds.width + 1);
    const result = await new AxeBuilder({ page })
      .include('[data-hub-musteats]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))
    ).toEqual([]);
    if (locale === 'en') {
      expect(
        await deck
          .locator('img')
          .first()
          .evaluate((image) => getComputedStyle(image).transform)
      ).toBe('none');
    }
    const explain = section.getByRole('button', {
      name: locale === 'de' ? "Wie funktioniert's?" : 'How does it work?',
      exact: true,
    });
    await expect(explain).toHaveCount(0);
    await section
      .getByRole('link', {
        name: locale === 'de' ? 'Mehr zu den Must Eats' : 'More about Must Eats',
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(new RegExp(`${locale === 'de' ? '' : '/en'}/must-eats$`));
  });
}

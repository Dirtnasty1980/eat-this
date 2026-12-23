import { articleHubLink } from './articleHubLinks';
import { describe, it, expect } from 'vitest';
import {
  bezirkGuideSlugs,
  categoryGuideSlugs,
  categoryMagazineSlugs,
} from './crossLinks';

describe('categoryGuideSlugs', () => {
  // Der Grund für die Zuordnung: /kategorie/coffee und der Artikel tragen fast
  // denselben Titel. Fällt die Zeile weg, ist der Doppel-Intent zurück.
  it('pairs the coffee hub with the cafés guide', () => {
    expect(categoryGuideSlugs('coffee')).toEqual(['beste-cafes-berlin']);
  });

  // Mehrere Guides je Hub sind der Normalfall: `sweets` nennt in seinem eigenen
  // Title „Eis, Donuts & Patisserie" und hat für jedes davon einen. Ein 1:1-Feld
  // hätte zwei davon unverlinkt gelassen.
  it('keeps every guide that competes with the same hub', () => {
    expect(categoryGuideSlugs('sweets')).toEqual([
      'beste-eisdielen-berlin',
      'donuts-berlin',
      'beste-baeckereien-berlin',
    ]);
    expect(categoryGuideSlugs('fast-food')).toEqual(['beste-burger-berlin']);
    expect(categoryGuideSlugs('drinks')).toHaveLength(2);
  });

  it('returns nothing for categories without a guide', () => {
    expect(categoryGuideSlugs('unknown')).toEqual([]);
    expect(categoryGuideSlugs('lunch')).toEqual([]);
    expect(categoryGuideSlugs('')).toEqual([]);
  });

  // Ohne diesen Schutz liefert ein Slug wie "constructor" die Object-Methode
  // und die Kategorieseite verlinkt auf /news/function%20Object().
  it('does not fall through to Object.prototype members', () => {
    expect(categoryGuideSlugs('constructor')).toEqual([]);
    expect(categoryGuideSlugs('toString')).toEqual([]);
  });
});

describe('bezirkGuideSlugs', () => {
  // Dieselbe Doppel-Antwort wie bei coffee: Bezirks-Guide und Hub verweisen
  // aufeinander.
  it('pairs each district hub with its guide', () => {
    expect(bezirkGuideSlugs('kreuzberg')).toEqual(['restaurants-kreuzberg']);
    expect(bezirkGuideSlugs('mitte')).toEqual(['restaurants-mitte', 'essen-torstrasse']);
    expect(articleHubLink('essen-torstrasse')?.href).toBe('/bezirk/mitte');
  });

  // Der einzige Guide, dessen Slug nicht dem Muster `restaurants-<bezirk>`
  // folgt — eine Ableitung aus dem Slug hätte ihn stillschweigend verfehlt.
  it('handles the district whose guide breaks the naming pattern', () => {
    expect(bezirkGuideSlugs('schoeneberg')).toEqual(['essen-trinken-schoeneberg']);
  });

  it('returns nothing for districts without a guide', () => {
    expect(bezirkGuideSlugs('lichtenberg')).toEqual([]);
    expect(bezirkGuideSlugs('constructor')).toEqual([]);
  });
});

describe('guide and hub navigation', () => {
  it('links both lunch portraits without recommending them for unrelated restaurants', () => {
    const stories = categoryMagazineSlugs('lunch');
    expect(stories).toEqual(['schuesseldienst-schoeneberg', 'kitten-deli-berlin-hummus-sabich']);
    for (const story of stories) expect(articleHubLink(story)?.href).toBe('/kategorie/lunch');
    expect(categoryGuideSlugs('lunch')).toEqual([]);
    expect(categoryMagazineSlugs('coffee')).toEqual(categoryGuideSlugs('coffee'));
  });

  it.each([
    ['neukoelln', 'reuterkiez-essen-neukoelln'],
    ['charlottenburg', 'restaurants-kantstrasse'],
  ])('links the neighbourhood guide and %s in both directions', (district, guide) => {
    expect(bezirkGuideSlugs(district)).toEqual([`restaurants-${district}`, guide]);
    expect(articleHubLink(guide)?.href).toBe(`/bezirk/${district}`);
  });

  it('links the pizza and dinner guides in both directions', () => {
    for (const [hub, guides] of Object.entries({
      pizza: ['beste-pizzerien-berlin'],
      dinner: ['restaurant-date-berlin', 'beste-italiener-berlin'],
    })) {
      expect(categoryGuideSlugs(hub)).toEqual(guides);
      for (const guide of guides) {
        expect(articleHubLink(guide)?.href).toBe(`/kategorie/${hub}`);
      }
    }
  });

  it('does not invent article links for unknown or inherited keys', () => {
    for (const slug of ['constructor', 'toString', 'unknown']) {
      expect(articleHubLink(slug)).toBeNull();
    }
  });
});

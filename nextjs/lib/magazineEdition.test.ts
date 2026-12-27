import { describe, expect, it } from 'vitest';
import { magazineEdition, magazineTitle, printedEdition } from './magazineEdition';

describe('magazineEdition', () => {
  it('keeps the original headline and sets its last line by language', () => {
    const slug = 'bar-basta-berlin-mitte-hip-hop-fleischbaellchen';
    const de = 'Bar Basta: Hip-Hop und Fleischbällchen';
    const en = 'Bar Basta: Hip-hop and meatballs';
    for (const [locale, title, ending] of [['de', de, 'Fleischbällchen'], ['en', en, 'and meatballs']] as const) {
      const edition = magazineEdition(slug, title, locale)!;
      expect(edition.accent).toBe(ending);
      expect([edition.intro, edition.accent].join(' ')).toBe(title);
    }
  });

  it('uses the spaced cover name in both languages', () => {
    for (const [locale, title, month] of [
      ['de', 'Sardinen.Bar: Guter Fisch muss nicht frisch sein', 'Dezember 2026'],
      ['en', 'Sardinen.Bar: Good fish doesn’t have to be fresh', 'December 2026'],
    ] as const) {
      expect(magazineTitle(title)).toBe(title.replace('.', ' '));
      const slug = 'sardinen-bar-berlin-schoeneberg-jahrgangssardinen';
      expect(printedEdition(slug, title, locale, 41, month)).toBe(`sardinen-${locale}`);
    }
  });

  it('leaves other stories to their studio layout', () => {
    expect(magazineEdition('new-story', 'Berlin', 'de')).toBeUndefined();
    expect(magazineEdition('constructor', 'Berlin', 'de')).toBeUndefined();
  });
});

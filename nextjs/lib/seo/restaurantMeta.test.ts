import { describe, it, expect } from 'vitest';
import {
  buildCuratedRestaurantTitle,
  buildMenuRestaurantTitle,
  buildRestaurantTitle,
  truncateAtSentence,
} from './restaurantMeta';

describe('buildRestaurantTitle', () => {
  it('builds the full DE pattern', () => {
    expect(
      buildRestaurantTitle({ name: 'Sofi', cuisineType: 'Bakery', district: 'Mitte', locale: 'de' })
    ).toBe('Sofi – Bäckerei in Berlin-Mitte');
  });

  it('uses the raw cuisine value on EN', () => {
    expect(
      buildRestaurantTitle({ name: 'Sofi', cuisineType: 'Bakery', district: 'Mitte', locale: 'en' })
    ).toBe('Sofi – Bakery in Berlin-Mitte');
  });

  it('falls back to "in Berlin" without district', () => {
    expect(
      buildRestaurantTitle({ name: 'Sofi', cuisineType: 'Bakery', district: null, locale: 'de' })
    ).toBe('Sofi – Bäckerei in Berlin');
  });

  it('avoids double Berlin when the name contains it', () => {
    expect(
      buildRestaurantTitle({
        name: '136 Berlin Restaurant',
        cuisineType: 'Peruvian',
        district: 'Mitte',
        locale: 'de',
      })
    ).toBe('136 Berlin Restaurant – Peruanisch in Mitte');
  });

  it('falls back to the unique name when cuisine and location exceed the budget', () => {
    const t = buildRestaurantTitle({
      name: 'Der Weinlobbyist Restaurant & Weinbar',
      cuisineType: 'Wine Bar',
      district: 'Prenzlauer Berg',
      locale: 'de',
    });
    expect(t).toBe('Der Weinlobbyist Restaurant & Weinbar');
    expect(t.length).toBeLessThanOrEqual(60);
  });

  it('passes unknown cuisine values through', () => {
    expect(
      buildRestaurantTitle({ name: 'X', cuisineType: 'Fusion', district: 'Mitte', locale: 'de' })
    ).toBe('X – Fusion in Berlin-Mitte');
  });

  it('handles missing cuisine and district', () => {
    expect(
      buildRestaurantTitle({ name: 'Sofi', cuisineType: null, district: null, locale: 'de' })
    ).toBe('Sofi – in Berlin');
  });
});

describe('truncateAtSentence', () => {
  it('returns short text unchanged', () => {
    expect(truncateAtSentence('Kurz und gut.')).toBe('Kurz und gut.');
  });

  it('cuts at the last sentence boundary before 155 chars', () => {
    const text =
      'Handgeformtes Sauerteigbrot aus dem Steinofen. Die Zimtschnecken haben Kultstatus und die Schlange reicht am Wochenende bis vor die Tür. ' +
      'Danach folgt ein dritter Satz, der definitiv über das Limit hinausschießt und abgeschnitten werden muss.';
    const out = truncateAtSentence(text);
    expect(out).toBe(
      'Handgeformtes Sauerteigbrot aus dem Steinofen. Die Zimtschnecken haben Kultstatus und die Schlange reicht am Wochenende bis vor die Tür.'
    );
    expect(out.length).toBeLessThanOrEqual(155);
  });

  it('falls back to a word boundary with ellipsis when no sentence end exists', () => {
    const text = 'wort '.repeat(60).trim();
    const out = truncateAtSentence(text);
    expect(out.endsWith(' …')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(155);
  });

  it('collapses whitespace', () => {
    expect(truncateAtSentence('Zwei  Leerzeichen\nund Umbruch.')).toBe(
      'Zwei Leerzeichen und Umbruch.'
    );
  });

  it('falls back to ellipsis when the only sentence end is in the first 40 chars', () => {
    const short = 'Ja. ' + 'x '.repeat(80).trim();
    const out = truncateAtSentence(short);
    expect(out.endsWith(' …')).toBe(true);
  });
});

describe('buildCuratedRestaurantTitle', () => {
  it('adds missing branch qualifiers before applying the title budget', () => {
    const stargarder = buildCuratedRestaurantTitle(
      'Hokey Pokey — Eispatisserie in Prenzlauer Berg',
      'Hokey Pokey Stargarder'
    );
    const oderberger = buildCuratedRestaurantTitle(
      'Hokey Pokey — Eispatisserie in Prenzlauer Berg',
      'Hokey Pokey Oderberger'
    );

    expect(stargarder).not.toBe(oderberger);
    expect(stargarder).toContain('Stargarder');
    expect(oderberger).toContain('Oderberger');
    expect(stargarder.length).toBeLessThanOrEqual(60);
    expect(oderberger.length).toBeLessThanOrEqual(60);
  });
});

describe('city in curated titles', () => {
  it('turns "in {Bezirk}" into "in Berlin-{Bezirk}"', () => {
    expect(
      buildCuratedRestaurantTitle(
        'Tacos el Rey – Hausgemachte Tortillas in Kreuzberg',
        'Tacos el Rey',
        'Kreuzberg'
      )
    ).toBe('Tacos el Rey – Hausgemachte Tortillas in Berlin-Kreuzberg');
  });

  it('qualifies the place, not a district in the name', () => {
    expect(
      buildCuratedRestaurantTitle(
        'Bonanza Coffee Mitte – Specialty Coffee in Mitte',
        'Bonanza Coffee Mitte',
        'Mitte'
      )
    ).toBe('Bonanza Coffee Mitte – Specialty Coffee in Berlin-Mitte');
  });

  it('appends the city when the title names no district', () => {
    expect(
      buildCuratedRestaurantTitle(
        'Pamela – Big-Mamma-Pizzeria am Gendarmenmarkt',
        'Pamela',
        'Mitte'
      )
    ).toBe('Pamela – Big-Mamma-Pizzeria am Gendarmenmarkt, Berlin');
  });

  it('leaves a title alone that already names Berlin', () => {
    expect(
      buildCuratedRestaurantTitle('Berliner Republik – Bier an der Spree', 'Berliner Republik', 'Mitte')
    ).toBe('Berliner Republik – Bier an der Spree');
  });

  it('keeps the curated title when the city would not fit', () => {
    const title = 'Jones Ice Cream Eberswalder — Ice Cream in Prenzlauer Berg';
    expect(buildCuratedRestaurantTitle(title, 'Jones Ice Cream Eberswalder', 'Prenzlauer Berg')).toBe(
      title
    );
  });
});

describe('title budget without the brand suffix', () => {
  // Genau die Titel, die mit Suffix mitten im Satz gekappt würden: über 49
  // Zeichen, und weg wäre der Bezirk, also das Standort-Keyword, für das die
  // Seite ranken soll.
  it('keeps a curated title that the brand suffix used to cut', () => {
    const t = buildCuratedRestaurantTitle(
      'Long March Canteen — Chinesische Tapas in Kreuzberg',
      'Long March Canteen',
      'Kreuzberg'
    );
    expect(t).toBe('Long March Canteen — Chinesische Tapas in Berlin-Kreuzberg');
    expect(t).not.toContain('…');
  });

  it.each(['Neapolitanisch', 'Neapolitan'])('keeps the branch and a complete %s title', (label) => {
    const name = 'Standard Serious Pizza Charlottenburg';
    const title = buildCuratedRestaurantTitle(
      `Standard Serious Pizza – ${label} in Charlottenburg`, name, 'Charlottenburg'
    );
    expect(title).toBe(`${name} – ${label}${label === 'Neapolitan' ? ', Berlin' : ''}`);
  });

  it('keeps the landmark when the city and district would not fit', () => {
    const t = buildCuratedRestaurantTitle(
      'Gorilla Bäckerei — Bakery auf dem EUREF-Campus in Berlin-Schöneberg',
      'Gorilla Bäckerei'
    );
    expect(t).toBe('Gorilla Bäckerei — Bakery auf dem EUREF-Campus, Berlin');
    expect(t.length).toBeLessThanOrEqual(60);
  });

  it('retains a district qualifier already present at the end of the curated title', () => {
    const title = 'Gorilla Bäckerei — Bakery on the EUREF-Campus, Schöneberg';
    expect(buildCuratedRestaurantTitle(title, 'Gorilla Bäckerei Schöneberg', 'Schöneberg'))
      .toBe('Gorilla Bäckerei Schöneberg — Bakery on the EUREF-Campus');
  });

  it('accepts a branch named in the subtitle when repeating it would overflow', () => {
    const title = 'Hokey Pokey – Eispatisserie an der Oderberger Straße';
    expect(buildCuratedRestaurantTitle(title, 'Hokey Pokey Oderberger', 'Prenzlauer Berg'))
      .toBe(title + ', Berlin');
  });

  it('leaves no brand suffix on the built title either', () => {
    const t = buildRestaurantTitle({
      name: 'Sofi',
      cuisineType: 'Bakery',
      district: 'Mitte',
      locale: 'de',
    });
    expect(t).toBe('Sofi – Bäckerei in Berlin-Mitte');
  });
});

describe('buildMenuRestaurantTitle', () => {
  const all = { hasPrice: true, hasHours: true } as const;

  it('names the city and what the page answers', () => {
    expect(buildMenuRestaurantTitle({ name: 'GEMELLO', ...all, locale: 'de' })).toBe(
      'GEMELLO Berlin: Speisekarte, Preise & Öffnungszeiten'
    );
    expect(buildMenuRestaurantTitle({ name: 'GEMELLO', ...all, locale: 'en' })).toBe(
      'GEMELLO Berlin: Menu, Prices & Opening Hours'
    );
  });

  it('promises only what the spot has', () => {
    expect(
      buildMenuRestaurantTitle({ name: 'Sofi', hasPrice: false, hasHours: true, locale: 'de' })
    ).toBe('Sofi Berlin: Speisekarte & Öffnungszeiten');
    expect(
      buildMenuRestaurantTitle({ name: 'Sofi', hasPrice: true, hasHours: false, locale: 'de' })
    ).toBe('Sofi Berlin: Speisekarte & Preise');
  });

  it('leaves a spot with nothing but the menu to the editorial title', () => {
    expect(
      buildMenuRestaurantTitle({ name: 'Sofi', hasPrice: false, hasHours: false, locale: 'de' })
    ).toBeNull();
  });

  it('does not double a Berlin that is in the name', () => {
    expect(buildMenuRestaurantTitle({ name: 'Luzii Berlin', ...all, locale: 'de' })).toBe(
      'Luzii Berlin: Speisekarte, Preise & Öffnungszeiten'
    );
  });

  it('drops the prices before the city when the name is long', () => {
    const t = buildMenuRestaurantTitle({
      name: 'Knödelwirtschaft SÜD Neukölln',
      ...all,
      locale: 'de',
    });
    expect(t).toBe('Knödelwirtschaft SÜD Neukölln Berlin: Karte & Öffnungszeiten');
    expect(t?.length).toBeLessThanOrEqual(60);
  });

  it('drops the city last', () => {
    expect(
      buildMenuRestaurantTitle({ name: 'Nathanja & Heinrich Café Bar Neukölln', ...all, locale: 'en' })
    ).toBe('Nathanja & Heinrich Café Bar Neukölln: Menu & Opening Hours');
  });

  it('gives up rather than cut a title', () => {
    expect(
      buildMenuRestaurantTitle({
        name: 'Tobi Ornot Tobe Restaurant by Tobias Felger im Hinterhof',
        ...all,
        locale: 'de',
      })
    ).toBeNull();
  });
});

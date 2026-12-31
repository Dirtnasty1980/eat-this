// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MapRestaurant } from '@/lib/types';
import { useMapFilters } from '../useMapFilters';
import { MUST_EATS_CATEGORY } from '../mapFilterParams';

/**
 * The picker counts: each row is counted against the OTHER chips, with its own
 * chip lifted, or picking "Neukölln" would make every other district read 0 and
 * the picker useless for switching.
 */

let nextId = 0;
function spot(partial: Partial<MapRestaurant>): MapRestaurant {
  nextId += 1;
  return {
    _id: `r${nextId}`,
    _createdAt: '2026-01-01',
    name: `Spot ${nextId}`,
    slug: `spot-${nextId}`,
    isClosed: false,
    lat: 52.5,
    lng: 13.4,
    mustEatCount: 0,
    ...partial,
  } as MapRestaurant;
}

it('aktualisiert Filter, Trefferzahl und Vorschläge zur Berliner Schließzeit', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-14T14:59:30Z'));
    const cafe = spot({
      name: 'AKKURAT Café',
      district: 'Mitte',
      openingHours: [{ days: 'Mon-Fri', hours: '08:30-16:00' }],
    });
    const restaurants = [cafe];
    const { result, unmount } = renderHook(() => useMapFilters({ restaurants, location: null }));
    act(() => result.current.setOpenOnly(true));
    expect(result.current.displayedRestaurants).toEqual([cafe]);
    expect(result.current.suggest('akkurat')).toEqual([cafe]);
    expect(result.current.optionCounts.byValue.bezirk.get('Mitte') ?? 0).toBe(1);
    act(() => vi.advanceTimersByTime(30_000));
    expect(result.current.displayedRestaurants).toEqual([]);
    expect(result.current.suggest('akkurat')).toEqual([]);
    expect(result.current.optionCounts.timeCandidates).toEqual([cafe]);
    expect(result.current.optionCounts.byValue.bezirk.get('Mitte') ?? 0).toBe(0);
    act(() => result.current.setOpenOnly(false));
    expect(result.current.displayedRestaurants).toEqual([cafe]);
    unmount();
  } finally {
    vi.useRealTimers();
  }
});

it('reads search-only fields on demand and reuses the index until the catalogue changes', () => {
  const readText = vi.fn(() => 'tortellini');
  const first = Object.defineProperty(spot({}), 'searchText', { get: readText });
  const { result, rerender } = renderHook(
    (restaurants: MapRestaurant[]) => useMapFilters({ restaurants, location: null }),
    { initialProps: [first] }
  );
  expect(readText).not.toHaveBeenCalled();
  expect(result.current.suggest('tortellini')).toEqual([first]);
  const reads = readText.mock.calls.length;
  expect(reads).toBeGreaterThan(0);
  act(() => result.current.setSearch('tortellini'));
  expect(readText).toHaveBeenCalledTimes(reads);
  expect(result.current.displayedRestaurants).toEqual([first]);
  rerender([spot({ name: 'Coffee' })]);
  expect(result.current.displayedRestaurants).toEqual([]);
});

const ROWS: MapRestaurant[] = [
  spot({
    bezirk: { name: 'Mitte' },
    priceRange: { currency: 'EUR', min: 20, max: 30 },
    categories: [{ name: 'Pizza', slug: 'pizza' }],
  }),
  spot({
    bezirk: { name: 'Mitte' },
    priceRange: { currency: 'EUR', min: 20, max: 30 },
    categories: [{ name: 'Dinner', slug: 'dinner' }],
  }),
  spot({
    bezirk: { name: 'Mitte' },
    priceRange: { currency: 'EUR', min: 10, max: 20 },
    categories: [{ name: 'Dinner', slug: 'dinner' }],
  }),
  spot({
    bezirk: { name: 'Neukölln' },
    priceRange: { currency: 'EUR', min: 10, max: 20 },
    categories: [{ name: 'Pizza', slug: 'pizza' }],
  }),
  spot({
    bezirk: { name: 'Wedding' },
    priceRange: { currency: 'EUR', min: 5, max: 10 },
    categories: [{ name: 'Dinner', slug: 'dinner' }],
  }),
] as MapRestaurant[];

/* Der Rest des Katalogs: noch ein günstiger Spot in Wedding, zwei 20-€-Spots
   in Mitte — und einer ab 100 €, der oben allein diese Preisstufe trägt. */
const MORE_ROWS: MapRestaurant[] = [
  spot({
    bezirk: { name: 'Wedding' },
    priceRange: { currency: 'EUR', min: 5, max: 10 },
    categories: [{ name: 'Dinner', slug: 'dinner' }],
  }),
  spot({
    bezirk: { name: 'Mitte' },
    priceRange: { currency: 'EUR', min: 20, max: 30 },
    categories: [{ name: 'Pizza', slug: 'pizza' }],
  }),
  spot({
    bezirk: { name: 'Mitte' },
    priceRange: { currency: 'EUR', min: 20, max: 30 },
    categories: [{ name: 'Pizza', slug: 'pizza' }],
  }),
  spot({
    bezirk: { name: 'Neukölln' },
    priceRange: { currency: 'EUR', min: 100 },
    categories: [{ name: 'Dinner', slug: 'dinner' }],
  }),
] as MapRestaurant[];

const CATALOGUE = [...ROWS, ...MORE_ROWS];

function mount() {
  return renderHook(() => useMapFilters({ restaurants: CATALOGUE, location: null }));
}

describe('useMapFilters option counts', () => {
  it('distinguishes an unknown query from a spot blocked by multiple filters', () => {
    const restaurants = [spot({
      name: 'Gazzo', bezirk: { name: 'Neukölln' }, priceRange: { currency: 'EUR', min: 20 },
    })];
    const { result } = renderHook(() => useMapFilters({ restaurants, location: null }));
    act(() => {
      result.current.setBezirk('Mitte');
      result.current.setPrice('100');
      result.current.setSearch('Gazzo');
    });
    expect(result.current.listRestaurants).toEqual([]);
    expect(result.current.optionCounts.all).toEqual({ category: 0, bezirk: 0, price: 0 });
    expect(result.current.optionCounts.hasQueryMatch).toBe(true);
    act(() => result.current.setSearch('Pizzzzza'));
    expect(result.current.optionCounts.hasQueryMatch).toBe(false);
  });

  it('counts every row of an untouched picker', () => {
    const { result } = mount();
    const { byValue } = result.current.optionCounts;

    expect(result.current.optionCounts.all).toEqual({ category: 9, bezirk: 9, price: 9 });
    // Neun Spots, ein Katalog.
    expect(byValue.bezirk.get('Mitte')).toBe(5);
    expect(byValue.bezirk.get('Neukölln')).toBe(2);
    expect(byValue.price.get('20')).toBe(4);
    expect(byValue.category.get('dinner')).toBe(5);
  });

  it('counts unique spots for All, including a missing price and overlapping categories', () => {
    const restaurants = [
      spot({ name: 'Cafe A', categories: [{ slug: 'lunch', name: 'Lunch' }, { slug: 'dinner', name: 'Dinner' }],
        priceRange: { currency: 'EUR', min: 20, max: 30 }, mustEatCount: 2 }),
      spot({ name: 'Cafe B', categories: [{ slug: 'lunch', name: 'Lunch' }] }),
      spot({ name: 'Bar' }),
    ];
    const { result } = renderHook(() => useMapFilters({ restaurants, location: null }));
    act(() => result.current.setSearch('Cafe'));
    expect(result.current.optionCounts.all).toEqual({ category: 2, bezirk: 2, price: 2 });
    expect(result.current.optionCounts.byValue.category.get(MUST_EATS_CATEGORY)).toBe(1);
    act(() => result.current.setCategory('lunch'));
    act(() => result.current.setPrice('20'));
    expect(result.current.optionCounts.all).toEqual({ category: 1, bezirk: 1, price: 2 });
    expect(result.current.optionCounts.byValue.category.get('dinner')).toBe(1);
    expect(result.current.optionCounts.byValue.price.get('20')).toBe(1);
  });

  it('narrows the other pickers once a chip is set', () => {
    const { result } = mount();
    act(() => result.current.setBezirk('Mitte'));

    const { byValue } = result.current.optionCounts;
    expect(result.current.optionCounts.all).toEqual({ category: 5, bezirk: 9, price: 5 });
    // Mitte hält vier 20-€-Spots und einen 10-€-Spot, und nichts unter 10.
    expect(byValue.price.get('20')).toBe(4);
    expect(byValue.price.get('10')).toBe(1);
    expect(byValue.price.get('u10')).toBeUndefined();
  });

  it('lifts a pickers own chip so it can still be switched', () => {
    const { result } = mount();
    act(() => result.current.setBezirk('Mitte'));

    // Counted with the Bezirk chip lifted: every district keeps its own total,
    // or the Bezirk picker would read 3 / 0 / 0 and offer no way out of Mitte.
    const { byValue } = result.current.optionCounts;
    expect(byValue.bezirk.get('Mitte')).toBe(5);
    expect(byValue.bezirk.get('Neukölln')).toBe(2);
    expect(byValue.bezirk.get('Wedding')).toBe(2);
  });

  it('combines the remaining chips', () => {
    const { result } = mount();
    act(() => result.current.setBezirk('Mitte'));
    act(() => result.current.setCategory('dinner'));

    // Mitte + Dinner = der 20-€-Spot und der 10-€-Spot.
    const { byValue } = result.current.optionCounts;
    expect(byValue.price.get('20')).toBe(1);
    expect(byValue.price.get('10')).toBe(1);
  });

  it('counts under the search query too, since it narrows like a chip', () => {
    const { result } = mount();
    act(() => result.current.setSearch('pizza'));

    // Vier Pizza-Spots: drei in Mitte, einer in Neukölln, keiner in Wedding.
    const { byValue } = result.current.optionCounts;
    expect(byValue.bezirk.get('Mitte')).toBe(3);
    expect(byValue.bezirk.get('Neukölln')).toBe(1);
    expect(byValue.bezirk.get('Wedding')).toBeUndefined();
  });
});

/* „Must Eats" im Kategorie-Picker: kein Sanity-Slug, sondern jeder Spot mit
   mindestens einer Must-Eat-Karte. */
describe('useMapFilters Must Eats', () => {
  const rows = [
    spot({
      bezirk: { name: 'Mitte' },
      mustEatCount: 2,
      categories: [{ name: 'Pizza', slug: 'pizza' }],
    }),
    spot({
      bezirk: { name: 'Mitte' },
      mustEatCount: 0,
      categories: [{ name: 'Pizza', slug: 'pizza' }],
    }),
    spot({ bezirk: { name: 'Wedding' }, mustEatCount: 1 }),
  ];
  const mountRows = () => renderHook(() => useMapFilters({ restaurants: rows, location: null }));

  it('zeigt nur Spots mit Must-Eat-Karte', () => {
    const { result } = mountRows();
    act(() => result.current.setCategory(MUST_EATS_CATEGORY));
    expect(result.current.displayedRestaurants.map((r) => r._id)).toEqual([
      rows[0]._id,
      rows[2]._id,
    ]);
  });

  it('zählt die Zeile wie jede Kategorie, gegen die anderen Chips', () => {
    const { result } = mountRows();
    expect(result.current.optionCounts.byValue.category.get(MUST_EATS_CATEGORY)).toBe(2);
    act(() => result.current.setBezirk('Mitte'));
    expect(result.current.optionCounts.byValue.category.get(MUST_EATS_CATEGORY)).toBe(1);
  });
});

/* Eine Suchanfrage hebt die Chips nicht auf: „pizza" mit Bezirk Mitte zeigt
   Pizza in Mitte. Wer filtert und dann tippt, sucht innerhalb dessen, was die
   Chips übrig lassen. */
describe('useMapFilters Suche mit Chips', () => {
  it('behält beim Abschicken die fachliche Reihenfolge und den Bezirksfilter', () => {
    const cafe = spot({ name: 'Café Neukölln', district: 'Neukölln', searchText: 'pizza | kuchen' });
    const pizzeria = spot({ name: 'Zola', district: 'Neukölln', cuisineType: 'Italian / Pizza' });
    const restaurants = [cafe, pizzeria, spot({ name: 'Pizza', district: 'Mitte' })];
    const { result } = renderHook(() => useMapFilters({ restaurants, location: null }));
    act(() => result.current.setBezirk('Neukölln'));
    expect(result.current.suggest('pizza')).toEqual([pizzeria, cafe]);
    act(() => result.current.setSearch('pizza'));
    expect(result.current.listRestaurants).toEqual([pizzeria, cafe]);
  });

  it('sucht nur in dem, was die Chips übrig lassen', () => {
    const { result } = mount();
    act(() => result.current.setBezirk('Mitte'));
    act(() => result.current.setSearch('pizza'));

    const treffer = result.current.displayedRestaurants;
    expect(treffer).toHaveLength(3);
    expect(treffer.every((r) => r.bezirk?.name === 'Mitte')).toBe(true);
  });

  it('bleibt leer, wenn Anfrage und Chips zusammen nichts treffen', () => {
    const { result } = mount();
    act(() => result.current.setBezirk('Wedding'));
    act(() => result.current.setSearch('pizza'));

    expect(result.current.displayedRestaurants).toHaveLength(0);
  });

  it('gibt die Chips wieder voll frei, sobald die Suche leer ist', () => {
    const { result } = mount();
    act(() => result.current.setBezirk('Mitte'));
    act(() => result.current.setSearch('pizza'));
    act(() => result.current.setSearch(''));

    expect(result.current.displayedRestaurants).toHaveLength(5);
  });
});

/**
 * The paywalled half of the catalogue counts in the pickers too: otherwise a
 * cuisine only locked spots carry would have no row, and a row of locked hits
 * would read 0 over visible dots.
 */
describe('useMapFilters with the paywalled spots in', () => {
  it('offers a price step that only locked spots carry', () => {
    const { result } = mount();

    expect(result.current.priceBucketIds).toContain('100');
    expect(result.current.optionCounts.byValue.price.get('100')).toBe(1);
  });

  it('still knows a real zero when it sees one', () => {
    const { result } = mount();
    act(() => result.current.setBezirk('Mitte'));

    // Nichts ab 100 € in Mitte, weder frei noch gesperrt: keine Zeile.
    expect(result.current.optionCounts.byValue.price.get('100')).toBeUndefined();
  });

  /* Marker und Liste zeigen dieselben Treffer. */
  it('hands the map and the list the same matches', () => {
    const { result } = mount();
    act(() => result.current.setPrice('u10'));

    expect(result.current.displayedRestaurants).toHaveLength(2);
    expect(result.current.listRestaurants).toHaveLength(2);
  });
});

/**
 * The order of the list itself, not the order the map payload was assembled in.
 */
describe('useMapFilters list order', () => {
  const ROW_ZOLA = spot({ name: 'Zola', mustEatCount: 0 });
  const ROW_ADANA = spot({ name: 'Adana', mustEatCount: 0 });
  const ROW_MUSTAFA = spot({ name: 'Mustafa', mustEatCount: 2 });
  const ROW_BUNKER = spot({ name: 'Bunker', mustEatCount: 3 });

  it('leads with the spots carrying Must Eats, then goes alphabetical', () => {
    const { result } = renderHook(() =>
      useMapFilters({
        restaurants: [ROW_ZOLA, ROW_ADANA, ROW_MUSTAFA, ROW_BUNKER],
        location: null,
      })
    );

    expect(result.current.listRestaurants.map((r) => r.name)).toEqual([
      'Bunker',
      'Mustafa',
      'Adana',
      'Zola',
    ]);
  });

  it('does not park an appended spot at the end', () => {
    // Die Payload-Reihenfolge ist ein Bauschritt, kein Ranking, und darf die
    // Liste nicht erreichen.
    const appended = spot({ name: 'Gazzo', mustEatCount: 1 });
    const { result } = renderHook(() =>
      useMapFilters({
        restaurants: [ROW_ZOLA, ROW_ADANA, ROW_MUSTAFA, appended],
        location: null,
      })
    );

    expect(result.current.listRestaurants.at(-1)?.name).not.toBe('Gazzo');
    expect(result.current.listRestaurants[1].name).toBe('Gazzo');
  });

  it('lets a location outrank everything', () => {
    const near = spot({ name: 'Zola', lat: 52.5, lng: 13.4, mustEatCount: 0 });
    const far = spot({ name: 'Mustafa', lat: 52.6, lng: 13.62, mustEatCount: 9 });
    const { result } = renderHook(() =>
      useMapFilters({ restaurants: [far, near], location: { lat: 52.5, lng: 13.4 } })
    );

    // Nine Must Eats do not beat standing in front of the door.
    expect(result.current.listRestaurants.map((r) => r.name)).toEqual(['Zola', 'Mustafa']);
  });

  /* Montag 09:00, viele Spots noch geschlossen. */
  const MON_9AM = new Date('2026-04-20T09:00:00');
  const MORNING = [{ days: 'Mo–Sa', hours: '07:00–18:00' }];
  const EVENING = [{ days: 'Mo–Sa', hours: '18:00–23:00' }];

  it('stellt geöffnete Spots vor geschlossene, darunter bleibt die Ordnung', () => {
    const closedMust = spot({ name: 'Bunker', mustEatCount: 3, openingHours: EVENING });
    const openPlain = spot({ name: 'Zola', mustEatCount: 0, openingHours: MORNING });
    const openMust = spot({ name: 'Mustafa', mustEatCount: 1, openingHours: MORNING });
    const { result } = renderHook(() =>
      useMapFilters({
        restaurants: [closedMust, openPlain, openMust],
        location: null,
        orderedAt: MON_9AM,
      })
    );
    expect(result.current.listRestaurants.map((r) => r.name)).toEqual([
      'Mustafa',
      'Zola',
      'Bunker',
    ]);
  });

  it('stellt auch mit Standort das Geöffnete vor das Nähere', () => {
    const nearClosed = spot({ name: 'Nah', lat: 52.5, lng: 13.4, openingHours: EVENING });
    const farOpen = spot({ name: 'Weit', lat: 52.6, lng: 13.62, openingHours: MORNING });
    const { result } = renderHook(() =>
      useMapFilters({
        restaurants: [nearClosed, farOpen],
        location: { lat: 52.5, lng: 13.4 },
        orderedAt: MON_9AM,
      })
    );
    expect(result.current.listRestaurants.map((r) => r.name)).toEqual(['Weit', 'Nah']);
  });

  it('lässt bei einer Suche die Treffergüte vor offen/geschlossen', () => {
    const nameHit = spot({ name: 'Eisbar', openingHours: EVENING });
    const textHit = spot({
      name: 'Café',
      searchText: 'zum schluss ein eis',
      openingHours: MORNING,
    });
    const { result } = renderHook(() =>
      useMapFilters({ restaurants: [textHit, nameHit], location: null, orderedAt: MON_9AM })
    );
    act(() => result.current.setSearch('eis'));
    expect(result.current.listRestaurants.map((r) => r.name)).toEqual(['Eisbar', 'Café']);
  });

  it('lets the map centre outrank the visitor once the map has been moved', () => {
    const nearMe = spot({ name: 'Zola', lat: 52.5, lng: 13.4, mustEatCount: 0 });
    const nearMap = spot({ name: 'Mustafa', lat: 52.6, lng: 13.62, mustEatCount: 0 });
    const { result } = renderHook(() =>
      useMapFilters({
        restaurants: [nearMe, nearMap],
        location: { lat: 52.5, lng: 13.4 },
        listCenter: { lat: 52.6, lng: 13.62 },
      })
    );

    // The list says what the map shows, not where the phone is.
    expect(result.current.listRestaurants.map((r) => r.name)).toEqual(['Mustafa', 'Zola']);
    // The markers' own order still works from the visitor.
    expect(result.current.displayedRestaurants.map((r) => r.name)).toEqual(['Zola', 'Mustafa']);
  });
});

/**
 * Die zwei Regeln, die den Chip-Rail kurz halten: Bezirke erst ab fünf Spots,
 * und ein Spot ohne gepflegten Preis fällt in keine Stufe.
 */
describe('useMapFilters, gekürzte Auswahllisten', () => {
  it('bietet nur Bezirke mit mindestens fünf Spots an', () => {
    const { result } = mount();

    // Mitte hat fünf, Neukölln und Wedding je zwei.
    expect(result.current.bezirkNames).toEqual(['Mitte']);
    // Gezählt wird trotzdem über alle — die Spots verschwinden nicht.
    expect(result.current.listRestaurants).toHaveLength(9);
  });

  it('steckt einen Spot ohne Preis in keine Stufe', () => {
    const ohnePreis = spot({ bezirk: { name: 'Mitte' }, categories: [] });
    const { result } = renderHook(() =>
      useMapFilters({ restaurants: [...ROWS, ohnePreis], location: null })
    );

    const summe = [...result.current.optionCounts.byValue.price.values()].reduce(
      (a, b) => a + b,
      0
    );
    expect(summe).toBe(ROWS.length);
    expect(result.current.listRestaurants).toHaveLength(ROWS.length + 1);
  });

  it('hält die Preisstufen in der Reihenfolge billig → teuer', () => {
    const { result } = mount();

    expect(result.current.priceBucketIds).toEqual(['u10', '10', '20', '100']);
  });
});

/**
 * Was man tippt, ist nicht, was in Sanity steht: Akzente („banh mi" für „Bánh
 * Mì") und das deutsche Küchen-Label („vietnamesisch" für `Vietnamese`).
 */
describe('useMapFilters Suche', () => {
  const SUCHZEILEN: MapRestaurant[] = [
    spot({ name: 'Saveur de Bánh Mì Mitte', cuisineType: 'Vietnamese' }),
    spot({ name: 'Monsieur Vuong', cuisineType: 'Vietnamese' }),
    spot({
      name: "KuchenRausch's Feinbäckerei",
      cuisineType: 'Bakery',
      address: 'Kastanienallee 12',
      bezirk: { name: 'Prenzlauer Berg' },
    }),
    spot({ name: 'Zur Bratpfanne', cuisineType: 'German / Fast Food' }),
    spot({ name: 'Osteria Numero 1', cuisineType: 'Italian', bezirk: { name: 'Neukölln' } }),
  ];
  const suche = (q: string) => {
    const { result } = renderHook(() => useMapFilters({ restaurants: SUCHZEILEN, location: null }));
    act(() => result.current.setSearch(q));
    return result.current.displayedRestaurants.map((r) => r.name);
  };

  it('findet Bánh Mì, auch ohne die Akzente zu tippen', () => {
    expect(suche('banh mi')).toEqual(['Saveur de Bánh Mì Mitte']);
  });

  it('findet es auch andersherum — Akzente getippt, ohne im Namen', () => {
    // „Neukölln" ist im Datensatz mit Umlaut geschrieben; wer ihn tippt, muss
    // ihn genauso finden wie wer ihn weglaesst.
    expect(suche('neukolln')).toEqual(['Osteria Numero 1']);
    expect(suche('neukölln')).toEqual(['Osteria Numero 1']);
  });

  it('findet die Kueche unter ihrem deutschen Namen', () => {
    expect(suche('vietnamesisch').sort()).toEqual(
      ['Monsieur Vuong', 'Saveur de Bánh Mì Mitte'].sort()
    );
  });

  it('findet sie weiterhin unter dem englischen Rohwert', () => {
    expect(suche('vietnamese').sort()).toEqual(
      ['Monsieur Vuong', 'Saveur de Bánh Mì Mitte'].sort()
    );
  });

  it('findet die Strasse — sie liegt ohnehin im Kartenpayload', () => {
    expect(suche('kastanienallee')).toEqual(["KuchenRausch's Feinbäckerei"]);
  });

  it('findet den Bezirk auch in der Kurzform, die auf den Aufklebern steht', () => {
    expect(suche("p'berg")).toEqual(["KuchenRausch's Feinbäckerei"]);
    expect(suche('prenzlauer')).toEqual(["KuchenRausch's Feinbäckerei"]);
  });

  it('stolpert nicht ueber den Apostroph im Namen', () => {
    // Welches der vier Apostroph-Zeichen im Namen steht, sieht man ihm nicht an.
    expect(suche('kuchenrauschs')).toEqual(["KuchenRausch's Feinbäckerei"]);
  });

  it('erfindet nichts dazu', () => {
    expect(suche('koreanisch')).toEqual([]);
  });
});

/**
 * Anfragen, die am echten Katalog Treffer finden müssen:
 * - „pizza neukölln": Der Satz muss nicht in einem Feld stehen.
 * - „doener", „neukoelln", „fruehstueck": Umlaute ausgeschrieben, wie man
 *   sie auf einer Tastatur ohne Umlaute tippt.
 * - „strasse": Alle Adressen schreiben „straße".
 * - „x-berg", „f'hain": So heißen die Kieze im Alltag.
 * Und „eis" darf nicht „Speiselokal" und „Geist im Glas" zu den Eisdielen
 * holen: Ein kurzes Wort zählt deshalb nur am Wortanfang.
 */
describe('useMapFilters Suche, zweite Runde', () => {
  const KATALOG: MapRestaurant[] = [
    spot({
      name: 'Gazzo',
      cuisineType: 'Italian',
      bezirk: { name: 'Neukölln' },
      categories: [{ name: 'Pizza', slug: 'pizza' }],
      address: 'Hobrechtstraße 57',
    }),
    spot({
      name: 'Standard Serious Pizza',
      cuisineType: 'Italian',
      bezirk: { name: 'Prenzlauer Berg' },
      categories: [{ name: 'Pizza', slug: 'pizza' }],
    }),
    spot({ name: 'Imren Grill', cuisineType: 'Döner', bezirk: { name: 'Neukölln' } }),
    spot({
      name: 'Café Kreuzberg',
      bezirk: { name: 'Kreuzberg' },
      categories: [{ name: 'Frühstück', slug: 'fruehstueck' }],
    }),
    spot({ name: 'Speiselokal Tulus Lotrek', bezirk: { name: 'Kreuzberg' } }),
    spot({ name: 'Natur Eis', bezirk: { name: 'Friedrichshain' }, lat: 52.6, lng: 13.6 }),
  ];
  const liste = (q: string, location: { lat: number; lng: number } | null = null) => {
    const { result } = renderHook(() => useMapFilters({ restaurants: KATALOG, location }));
    act(() => result.current.setSearch(q));
    return result.current.listRestaurants.map((r) => r.name);
  };

  it('verlangt jedes Wort irgendwo, nicht den ganzen Satz in einem Feld', () => {
    expect(liste('pizza neukölln')).toEqual(['Gazzo']);
    expect(liste('neukölln pizza')).toEqual(['Gazzo']);
  });

  it('versteht ausgeschriebene Umlaute', () => {
    expect(liste('doener')).toEqual(['Imren Grill']);
    expect(liste('neukoelln').sort()).toEqual(['Gazzo', 'Imren Grill']);
    expect(liste('fruehstueck')).toEqual(['Café Kreuzberg']);
  });

  it('liest ss als ß', () => {
    expect(liste('hobrechtstrasse')).toEqual(['Gazzo']);
  });

  it('kennt die Kiez-Namen', () => {
    for (const q of ['x-berg', 'xberg', 'X-Berg']) {
      expect(liste(q).sort(), q).toEqual(['Café Kreuzberg', 'Speiselokal Tulus Lotrek']);
    }
    expect(liste("f'hain")).toEqual(['Natur Eis']);
    expect(liste('p-berg')).toEqual(['Standard Serious Pizza']);
  });

  it('findet ein Wort nicht mitten in einem anderen', () => {
    /* „eis" steckt in „Speiselokal" und ist dort kein Treffer. */
    const amSpeiselokal = { lat: 52.5, lng: 13.4 };
    expect(liste('eis', amSpeiselokal)).toEqual(['Natur Eis']);
  });
});

/**
 * Anfragen, die auf Produktion Treffer finden müssen:
 * - „kastanienallee", „weserstr": Die Adresse steht im Kartenpayload.
 * - „brunch", „kebab", „nkln": Synonyme und Schreibvarianten.
 * - „piza": ein Buchstabe daneben.
 */
describe('useMapFilters Suche, dritte Runde', () => {
  const KATALOG: MapRestaurant[] = [
    spot({
      name: 'Gazzo',
      cuisineType: 'Italian',
      bezirk: { name: 'Neukölln' },
      categories: [{ name: 'Pizza', slug: 'pizza' }],
      address: 'Hobrechtstraße 57, 12047 Berlin, Deutschland',
    }),
    spot({
      name: 'Bursa Uludag Kebapcisi',
      cuisineType: 'Turkish',
      bezirk: { name: 'Schöneberg' },
      address: 'Weserstr. 208, 12047 Berlin, Deutschland',
    }),
    spot({
      name: 'Café Frieda',
      cuisineType: 'Café',
      bezirk: { name: 'Prenzlauer Berg' },
      categories: [{ name: 'Frühstück', slug: 'fruehstueck', nameEn: 'Breakfast' }],
    }),
    spot({ name: 'Jones Ice Cream', cuisineType: 'Ice Cream', bezirk: { name: 'Schöneberg' } }),
    spot({ name: 'Reisbar', cuisineType: 'Japanese', bezirk: { name: 'Mitte' } }),
    spot({ name: 'Crapulix', cuisineType: 'Bakery', bezirk: { name: 'Steglitz' } }),
    spot({ name: 'Rutz', cuisineType: 'Wine Bar', bezirk: { name: 'Mitte' } }),
  ];
  const liste = (q: string) => {
    const { result } = renderHook(() => useMapFilters({ restaurants: KATALOG, location: null }));
    act(() => result.current.setSearch(q));
    return result.current.listRestaurants.map((r) => r.name).sort();
  };

  it('findet die Strasse in beiden Schreibweisen', () => {
    expect(liste('weserstr')).toEqual(['Bursa Uludag Kebapcisi']);
    expect(liste('weserstrasse')).toEqual(['Bursa Uludag Kebapcisi']);
    expect(liste('weserstraße')).toEqual(['Bursa Uludag Kebapcisi']);
    expect(liste('hobrechtstr')).toEqual(['Gazzo']);
    expect(liste('hobrechtstr.')).toEqual(['Gazzo']);
  });

  it('kennt Synonyme', () => {
    expect(liste('brunch')).toEqual(['Café Frieda']);
    expect(liste('kebab')).toEqual(['Bursa Uludag Kebapcisi']);
    expect(liste('döner')).toEqual(['Bursa Uludag Kebapcisi']);
    expect(liste('nkln')).toEqual(['Gazzo']);
    expect(liste('gelato')).toEqual(['Jones Ice Cream']);
    expect(liste('wein')).toEqual(['Rutz']);
    /* Pasta meint Pasta, nicht jede italienische Küche. */
    expect(liste('pasta')).toEqual([]);
    expect(liste('brot')).toEqual(['Crapulix']);
  });

  it('verlangt auch mit Synonym jedes Wort', () => {
    expect(liste('pizza nkln')).toEqual(['Gazzo']);
    expect(liste('kebab nkln')).toEqual([]);
  });

  it('verzeiht einen Buchstaben daneben, wenn sonst nichts kaeme', () => {
    expect(liste('piza')).toEqual(['Gazzo']);
    expect(liste('pizzza')).toEqual(['Gazzo']);
    expect(liste('krapulix')).toEqual(['Crapulix']);
  });

  it('bleibt exakt, solange es exakte Treffer gibt', () => {
    // „eis" steht mitten in „Reisbar" (wie „Speiselokal" in Runde zwei) —
    // das ist die exakte Suche, nicht der Tippfehler-Durchgang.
    expect(liste('reisbar')).toEqual(['Reisbar']);
    // „rutz" hat einen exakten Treffer; „ruts"/„putz" darf der Rückfall nicht
    // dazuholen, weil die exakte Suche schon liefert.
    expect(liste('rutz')).toEqual(['Rutz']);
  });

  it('raet bei kurzen Woertern nicht', () => {
    expect(liste('ruz')).toEqual([]);
  });

  it('erfindet weiterhin nichts', () => {
    expect(liste('koreanisch')).toEqual([]);
    expect(liste('sushi')).toEqual([]);
  });
});

it('beachtet Schließtage im Jetzt-geöffnet-Filter und den Trefferzahlen', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2027-01-01T12:00Z'));
    const restaurants = [
      spot({
        openingHours: [{ days: 'daily', hours: '11:00–22:00' }],
        specialOpeningHours: [{ from: '2027-01-01', hours: 'closed' }],
      }),
      spot({ district: 'Mitte', specialOpeningHours: [{ from: '2027-01-01', hours: '12:00–18:00' }] }),
    ];
    const { result, unmount } = renderHook(() => useMapFilters({ restaurants, location: null }));
    act(() => result.current.setOpenOnly(true));
    expect(result.current.displayedRestaurants).toEqual([restaurants[1]]);
    expect(result.current.optionCounts.byValue.bezirk.get('Mitte') ?? 0).toBe(1);
    unmount();
  } finally {
    vi.useRealTimers();
  }
});

it('loads extra terms once on search and updates an already submitted query and suggestions', async () => {
  const restaurant = spot({ name: 'Roma', district: 'Mitte' });
  const restaurants = [restaurant];
  const pending = Promise.withResolvers<Response>();
  const fetchTerms = vi.fn(() => pending.promise);
  vi.stubGlobal('fetch', fetchTerms);
  try {
    const { result, rerender } = renderHook(
      (searchOpen: boolean) => useMapFilters({ restaurants, location: null, deferredSearch: true, searchOpen }),
      { initialProps: false }
    );
    expect(fetchTerms).not.toHaveBeenCalled();
    rerender(true);
    expect(fetchTerms).toHaveBeenCalledWith('/api/map-search', expect.anything());
    expect(result.current.suggest('roma')).toEqual([restaurant]);
    act(() => result.current.setSearch('tortellini'));
    expect(result.current.displayedRestaurants).toEqual([]);
    await act(async () => pending.resolve(Response.json({ [restaurant._id]: 'Tortellini | Pasta' })));
    expect(result.current.displayedRestaurants[0]).toBe(restaurant);
    expect(result.current.suggestTerms('tort')).toMatchObject([{ label: 'Tortellini' }]);
    expect(result.current.optionCounts.byValue.bezirk.get('Mitte')).toBe(1);
    act(() => result.current.setSearch(''));
    rerender(false);
    rerender(true);
    expect(fetchTerms).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('keeps local search on network failure and retries when the search reopens', async () => {
  const restaurant = spot({ name: 'Roma' });
  const restaurants = [restaurant];
  const fetchTerms = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ [restaurant._id]: 'Tortellini | Pasta' }));
  vi.stubGlobal('fetch', fetchTerms);
  try {
    const { result, rerender } = renderHook(
      (searchOpen: boolean) => useMapFilters({ restaurants, location: null, deferredSearch: true, searchOpen }),
      { initialProps: false }
    );
    await act(async () => rerender(true));
    expect(result.current.suggest('roma')).toEqual([restaurant]);
    rerender(false);
    await act(async () => rerender(true));
    expect(result.current.suggest('tortellini')).toEqual([restaurant]);
    expect(fetchTerms).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('Nähe in Suche und Kartenliste', () => {
  const east = spot({ name: 'Pizza Zebra', lng: 13.55 });
  const west = spot({ name: 'Pizza Amsel', lng: 13.31 });
  const exact = spot({ name: 'Pizza', lng: 13.1 });
  const restaurants = [west, east, exact];

  it('uses distance only to break ties and follows a moved map', () => {
    const { result, rerender } = renderHook((listCenter: { lat: number; lng: number } | null) =>
      useMapFilters({ restaurants, listCenter, location: east }), { initialProps: null as typeof east | null });
    expect(result.current.suggest('pizza')).toEqual([exact, east, west]);
    rerender(west);
    expect(result.current.suggest('pizza')).toEqual([exact, west, east]);
  });

  it('prioritises the visible area without discarding pins or demoting exact matches', () => {
    const { result } = renderHook(() => useMapFilters({
      restaurants, location: west, listCenter: { lat: 52.5, lng: 13.4, visible: new Set([east._id]) },
    }));
    expect(result.current.listRestaurants[0]).toBe(east);
    expect(result.current.displayedRestaurants).toHaveLength(3);
    act(() => result.current.setSearch('pizza'));
    expect(result.current.listRestaurants).toEqual([exact, east, west]);
  });
});

describe('alternatives for empty searches', () => {
  const pizza = spot({ name: 'Pizza Klub', district: 'Neukölln', priceRange: { currency: 'EUR', min: 20, max: 30 } });
  const other = spot({ name: 'Pizza West', district: 'Mitte', priceRange: { currency: 'EUR', min: 20, max: 30 } });
  const cafe = spot({ name: 'Café', district: 'Neukölln' });
  const restaurants = [cafe, other, pizza, spot({ name: 'Deli' })];
  const setup = () => renderHook(() => useMapFilters({ restaurants, location: null })).result;

  it('suggests a repeated-letter correction without changing the query or the actual results', () => {
    const state = setup();
    act(() => {
      state.current.setBezirk('Neukölln');
      state.current.setSearch('Pizzzzza');
    });
    expect(state.current.alternatives('Pizzzzza')).toEqual({ kind: 'related', spots: [pizza] });
    expect(state.current.alternatives('Pizzaaaaa')).toEqual({ kind: 'related', spots: [pizza] });
    expect(state.current.search).toBe('Pizzzzza');
    expect(state.current.listRestaurants).toEqual([]);
    expect(state.current.displayedRestaurants).toEqual([]);
    expect(state.current.optionCounts.all.price).toBe(0);
  });

  it('keeps the subject ahead of a place-only match and discloses a filter exception', () => {
    const state = setup();
    act(() => state.current.setBezirk('Mitte'));
    expect(state.current.alternatives('Pizza Neukölln xyzxyz')).toEqual({ kind: 'relatedOutside', spots: [pizza] });
    expect(state.current.alternatives('Café')).toEqual({ kind: 'outside', spots: [cafe] });
  });

  it('relaxes only the named filter and never changes the selection', () => {
    const state = setup();
    act(() => {
      state.current.setBezirk('Neukölln');
      state.current.setPrice('100');
    });
    expect(state.current.alternatives('Pizza', 'price')).toEqual({ kind: 'outside', spots: [pizza] });
    expect(state.current.bezirk).toBe('Neukölln');
    expect(state.current.price).toBe('100');
  });

  it('labels discovery honestly, prefers eligible spots and caps the group at three', () => {
    const state = setup();
    expect(state.current.alternatives('xyzxyz')).toEqual({ kind: 'discover', spots: restaurants.slice(0, 3) });
    act(() => state.current.setBezirk('Mitte'));
    expect(state.current.alternatives('xyzxyz')).toEqual({ kind: 'discover', spots: [other] });
    act(() => state.current.setBezirk('Wedding'));
    expect(state.current.alternatives('xyzxyz')?.kind).toBe('discoverOutside');
    expect(state.current.alternatives('   ')).toBeUndefined();
  });
});

it('scopes pins, rows, counts and suggestions to the chosen area without losing the full picker', () => {
  const inside = spot({ name: 'Cafe Eins', bezirk: { name: 'Mitte' } });
  const restaurants = [inside, ...Array.from({ length: 5 }, (_, i) =>
    spot({ name: 'Cafe West ' + i, bezirk: { name: 'Wedding' } }))];
  const { result, rerender } = renderHook(
    (areaIds: Set<string> | null) => useMapFilters({ restaurants, areaIds, location: null }),
    { initialProps: new Set([inside._id]) as Set<string> | null }
  );
  expect(result.current.bezirkNames).toContain('Wedding');
  expect(result.current.displayedRestaurants).toEqual([inside]);
  expect(result.current.listRestaurants).toEqual([inside]);
  expect(result.current.optionCounts.all.category).toBe(1);
  expect(result.current.suggest('Cafe')).toEqual([inside]);
  act(() => result.current.setSearch('West'));
  expect(result.current.displayedRestaurants).toHaveLength(0);
  expect(result.current.outsideArea).toHaveLength(3);
  rerender(null);
  expect(result.current.search).toBe('West');
  expect(result.current.listRestaurants).toHaveLength(5);
  expect(result.current.outsideArea).toBeUndefined();
});

it('uses unrounded GPS distances for nearby rows, counts and suggestions and follows a new fix', () => {
  const location = { lat: 52.5, lng: 13.4 };
  const cafe = (metres: number) => spot({
    name: 'Cafe ' + metres, lat: location.lat + metres / 111195,
    categories: [{ slug: 'dinner', name: 'Dinner' }],
  });
  const restaurants = [cafe(499), cafe(501), cafe(1500), cafe(2200), spot({ name: 'Other' })];
  const { result, rerender } = renderHook(
    (fix: typeof location | null) => useMapFilters({ restaurants, location: fix, radius: 500 }),
    { initialProps: location as typeof location | null }
  );
  act(() => {
    result.current.setCategory('dinner');
    result.current.setSearch('Cafe');
  });
  expect(result.current.radiusCounts).toEqual({ 500: 1, 1000: 2, 2000: 3, all: 4 });
  expect(result.current.optionCounts.all.price).toBe(1);
  expect(result.current.displayedRestaurants).toEqual([restaurants[0]]);
  expect(result.current.suggest('Cafe')).toEqual([restaurants[0]]);
  rerender({ lat: 52.6, lng: 13.4 });
  expect(result.current.listRestaurants).toHaveLength(0);
  expect(result.current.outsideArea?.[0]).toBe(restaurants[3]);
  rerender(null);
  expect(result.current.radiusCounts).toBeNull();
  expect(result.current.listRestaurants).toHaveLength(4);
  expect(result.current.search).toBe('Cafe');
  expect(result.current.category).toBe('dinner');
});

it('filters the pins, list, suggestions and counts at the chosen Berlin time', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-14T08:00:00Z'));
    const cafe = spot({ name: 'Pizza Tag', district: 'Mitte', openingHours: [{ days: 'Mon-Fri', hours: '08:00-16:00' }] });
    const dinner = spot({ name: 'Pizza Abend', district: 'Mitte', openingHours: [{ days: 'Tue', hours: '18:00-22:00' }] });
    const restaurants = [cafe, dinner];
    const { result, unmount } = renderHook(() => useMapFilters({ restaurants, location: null }));
    act(() => {
      result.current.setSearch('pizza');
      result.current.setOpenOnly('2026-12-15T20:00');
    });
    expect(result.current.optionCounts.timeCandidates).toEqual([cafe, dinner]);
    expect(result.current.listRestaurants).toEqual([dinner]);
    expect(result.current.displayedRestaurants).toEqual([dinner]);
    expect(result.current.suggest('pizza')).toEqual([dinner]);
    expect(result.current.optionCounts.byValue.bezirk.get('Mitte')).toBe(1);
    act(() => result.current.setOpenOnly(true));
    expect(result.current.listRestaurants).toEqual([cafe]);
    expect(result.current.search).toBe('pizza');
    unmount();
  } finally {
    vi.useRealTimers();
  }
});

it('zählt zum vollständigen Gericht auch Namen und nur die aktuell zugelassenen Spots', () => {
  const restaurants = [
    spot({ name: 'Süß', searchText: 'zimtschnecke | schnecken', district: 'Mitte' }),
    spot({ name: 'Zimtschnecke Berlin', district: 'Mitte' }),
    spot({ name: 'Cafe', searchText: 'zimtschnecke | kuchen', district: 'Wedding' }),
    spot({ name: 'Zimtschokolade', district: 'Mitte' }),
  ];
  const { result } = renderHook(() => useMapFilters({ restaurants, location: null }));
  expect(result.current.suggestTerms('Zimtsch')[0]).toMatchObject({ label: 'zimtschnecke', discoverCount: 3 });
  act(() => result.current.setBezirk('Mitte'));
  expect(result.current.suggestTerms('Zimtsch')[0]?.discoverCount).toBe(2);
  act(() => result.current.setSearch('zimtschnecke'));
  expect(result.current.listRestaurants).toHaveLength(2);
  act(() => result.current.setBezirk('Wedding'));
  expect(result.current.suggestTerms('zimtschnecke')[0]?.discoverCount).toBeUndefined();
});

it('ordnet vollständige Preisspannen zuerst und erhält Pins und exakte Namen', () => {
  const broad = spot({ name: 'Brot', mustEatCount: 2, priceRange: { min: 1, max: 20 } });
  const narrow = spot({ name: 'Brot & Salz', priceRange: { min: 1, max: 10 } });
  const restaurants = [broad, narrow];
  const { result } = renderHook(() => useMapFilters({ restaurants, location: null }));
  expect(result.current.listRestaurants).toEqual(restaurants);
  act(() => result.current.setPrice('u10'));
  expect(result.current.listRestaurants).toEqual([narrow, broad]);
  expect(result.current.displayedRestaurants).toEqual(restaurants);
  act(() => result.current.setSearch('Brot'));
  expect(result.current.listRestaurants).toEqual(restaurants);
});

it('trennt Café und Pizzafenster in Liste, Suche, Zählern und Zeitvorschlägen', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
    const cafe = spot({
      name: 'Common', categories: [{ slug: 'pizza', name: 'Pizza' }],
      categoryTips: [{ slug: 'pizza', eveningWindow: true }],
      openingHours: [{ days: 'Wed-Fri', hours: '08:30–16:00, 18:00–22:30' }],
      specialOpeningHours: [{ from: '2026-12-17', hours: '08:30–12:30' }],
    });
    const { result, unmount } = renderHook(() => useMapFilters({ restaurants: [cafe], location: null }));
    act(() => result.current.setOpenOnly(true));
    expect(result.current.displayedRestaurants).toEqual([cafe]);
    expect(result.current.optionCounts.byValue.category.get('pizza') ?? 0).toBe(0);
    expect(result.current.suggest('pizza')).toEqual([]);
    expect(result.current.suggest('Common')).toEqual([cafe]);
    act(() => result.current.setCategory('pizza'));
    expect(result.current.listRestaurants).toEqual([]);
    expect(result.current.optionCounts.timeCandidates[0].openingHours?.[0].hours).toBe('18:00–22:30');
    act(() => result.current.setOpenOnly('2026-12-16T18:00'));
    expect(result.current.displayedRestaurants).toEqual([cafe]);
    act(() => result.current.setOpenOnly('2026-12-17T18:00'));
    expect(result.current.displayedRestaurants).toEqual([]);
    act(() => {
      result.current.setCategory('All');
      result.current.setSearch('Pizza');
      result.current.setOpenOnly(true);
    });
    expect(result.current.displayedRestaurants).toEqual([]);
    act(() => result.current.setOpenOnly(false));
    expect(result.current.displayedRestaurants).toEqual([cafe]);
    unmount();
  } finally {
    vi.useRealTimers();
  }
});

it('keeps the same order when submitting a dish suggestion with multiple branches', () => {
  const restaurants = [
    spot({ name: 'A Ramen Mitte', district: 'Mitte', mustEatCount: 1 }),
    spot({ name: 'A Ramen Wedding', district: 'Wedding', mustEatCount: 1 }),
    spot({ name: 'B Ramen' }),
    spot({ name: 'Z Ramen', mustEatCount: 3 }),
  ];
  const { result } = renderHook(() => useMapFilters({ restaurants, location: null }));
  const suggestions = result.current.suggest('Ramen');
  expect(suggestions.map(r => r.name)).toEqual(['Z Ramen', 'A Ramen Mitte', 'B Ramen', 'A Ramen Wedding']);
  act(() => result.current.setSearch('Ramen'));
  expect(result.current.listRestaurants).toEqual(suggestions);
});

it('keeps exact names ahead of a more popular partial match after submitting', () => {
  const branch = spot({ name: 'Bar Mitte', district: 'Mitte' });
  const partial = spot({ name: 'Espresso Bar', mustEatCount: 3 });
  const restaurants = [partial, branch];
  const { result } = renderHook(() => useMapFilters({ restaurants, location: null }));
  expect(result.current.suggest('Bar')).toEqual([branch, partial]);
  act(() => result.current.setSearch('Bar'));
  expect(result.current.listRestaurants).toEqual([branch, partial]);
});

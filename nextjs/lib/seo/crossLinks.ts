/**
 * Die Kategorieseiten, denen ein Magazin-Guide dieselbe Frage beantwortet.
 *
 * Hub und Guide konkurrieren sonst um dieselbe Suche: Der Sanity-Artikel unter
 * `/news/beste-cafes-berlin` trägt praktisch denselben Titel wie
 * `/kategorie/coffee`. Ein Redirect wäre falsch, die beiden Seiten sind nicht
 * dasselbe: Der Hub listet jeden Café-Spot, der Guide erzählt einige davon aus.
 * Diese Zeile stellt die Beziehung her, Übersicht und Vertiefung statt zwei
 * konkurrierender Antworten. (Die alten `/guides/`-Pfade leiten auf die
 * Kategorieseiten weiter, siehe next.config.ts.)
 *
 * Mehrere Guides pro Hub sind der Normalfall: `sweets` nennt in seinem eigenen
 * Title „Eis, Donuts & Patisserie" und hat für jedes davon einen. Die
 * Reihenfolge folgt dieser Aufzählung.
 */
const CATEGORY_GUIDES: Record<string, readonly string[]> = {
  coffee: ['beste-cafes-berlin'],
  pizza: ['beste-pizzerien-berlin'],
  dinner: ['restaurant-date-berlin', 'beste-italiener-berlin'],
  'fine-dining': ['fine-dining-berlin'],
  breakfast: ['bester-brunch-berlin'],
  drinks: ['beste-cocktailbars-berlin', 'beste-weinbars-berlin'],
  sweets: ['beste-eisdielen-berlin', 'donuts-berlin', 'beste-baeckereien-berlin'],
  'fast-food': ['beste-burger-berlin'],
};

/**
 * Dieselbe Beziehung für die Bezirke. `essen-trinken-schoeneberg` bricht das
 * Namensmuster der übrigen; die Zuordnung läuft deshalb über diese Tabelle und
 * nicht über den Slug.
 */
const BEZIRK_GUIDES: Record<string, readonly string[]> = {
  mitte: ['restaurants-mitte', 'essen-torstrasse'],
  kreuzberg: ['restaurants-kreuzberg'],
  neukoelln: ['restaurants-neukoelln', 'reuterkiez-essen-neukoelln'],
  'prenzlauer-berg': ['restaurants-prenzlauer-berg'],
  charlottenburg: ['restaurants-charlottenburg', 'restaurants-kantstrasse'],
  schoeneberg: ['essen-trinken-schoeneberg'],
};

/**
 * `Object.hasOwn` statt eines schlichten Zugriffs: der Slug kommt aus der URL,
 * und `/kategorie/constructor` würde sonst die geerbte Object-Methode treffen
 * und einen Link auf `/news/function%20Object()` bauen.
 */
function lookup(table: Record<string, readonly string[]>, slug: string): readonly string[] {
  return Object.hasOwn(table, slug) ? table[slug] : [];
}

/** Die Guide-Slugs zu einer Kategorie — leer, wenn es keinen gibt. */
export function categoryGuideSlugs(categorySlug: string): readonly string[] {
  return lookup(CATEGORY_GUIDES, categorySlug);
}

// Einzelporträts passen zur Rubrik, aber nicht als Ersatz für einen Guide
// auf der Detailseite eines anderen Restaurants.
export function categoryMagazineSlugs(categorySlug: string): readonly string[] {
  return categorySlug === 'lunch'
    ? ['schuesseldienst-schoeneberg', 'kitten-deli-berlin-hummus-sabich']
    : categoryGuideSlugs(categorySlug);
}

/** Die Guide-Slugs zu einem Bezirk — leer, wenn es keinen gibt. */
export function bezirkGuideSlugs(bezirkSlug: string): readonly string[] {
  return lookup(BEZIRK_GUIDES, bezirkSlug);
}

// Zwei eigenständige Adressen mit unterschiedlicher Küche und demselben Namen.
export function otherFileAstoLocation(slug: string, locale: 'de' | 'en') {
  if (slug === 'file-asto') {
    return { href: '/restaurant/file-asto-taverna', label: 'File Asto Taverna · Kreuzberg' };
  }
  if (slug === 'file-asto-taverna') {
    const bar = locale === 'de' ? 'Weinbar' : 'Wine bar';
    return { href: '/restaurant/file-asto', label: `File Asto · ${bar} · Prenzlauer Berg` };
  }
  return null;
}

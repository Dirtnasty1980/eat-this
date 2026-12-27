/** The last line is set separately in each language. Slugs survive renumbering. */
type Edition = [layout: 'night' | 'wide' | 'print', place: string, de: number, en: number];

const editions: Record<string, Edition> = {
  'fleischerei-berlin-schnitzel': ['night', 'Prenzlauer Berg', 1, 1],
  'bar-basta-berlin-mitte-hip-hop-fleischbaellchen': ['print', 'Mitte', 1, 2],
  'sardinen-bar-berlin-schoeneberg-jahrgangssardinen': ['night', 'Schöneberg', 3, 3],
  'kitten-deli-berlin-hummus-sabich': ['night', 'Berlin', 2, 3],
  'peter-schlemihl-berlin-kreuzberg': ['print', 'Kreuzberg', 2, 2],
  'reuterkiez-essen-neukoelln': ['night', 'Neukölln', 2, 2],
  'fruehstueck-3000-kreuzberg-chicken': ['wide', 'Kreuzberg', 4, 3],
  'kink-berlin-tatar': ['night', 'Berlin', 2, 3],
  'hier-saisonkueche-ueber-dem-alten-banktresor': ['night', 'Berlin', 2, 3],
  'ramen-berlin-cocolo-sori-fukagawa-kadewe': ['night', 'Berlin', 3, 3],
  'gazzo-pizza-neukoelln': ['wide', 'Neukölln', 2, 3],
  'schuesseldienst-schoeneberg': ['night', 'Schöneberg', 2, 2],
  'essen-torstrasse': ['wide', 'Berlin', 2, 3],
  'restaurants-kantstrasse': ['night', 'Berlin', 3, 3],
  'aris-berlin-burger-kreuzberg': ['night', 'Kreuzberg', 3, 3],
  'crapulix-croissant-steglitz': ['print', 'Steglitz', 2, 2],
  'franzoesische-restaurants-berlin': ['night', 'Berlin', 3, 3],
  'chinesische-restaurants-berlin': ['night', 'Berlin', 4, 4],
  'deutsche-restaurants-berlin': ['night', 'Berlin', 3, 3],
  'griechische-restaurants-berlin': ['night', 'Berlin', 2, 2],
  'oesterreichische-restaurants-berlin': ['wide', 'Berlin', 1, 2],
  'beste-pizzerien-berlin': ['print', 'Berlin', 5, 3],
  'restaurant-date-berlin': ['night', 'Berlin', 3, 3],
  'kolo-coffee-berlin': ['night', 'Berlin', 2, 3],
  'beste-baeckereien-berlin': ['night', 'Berlin', 2, 2],
  'beste-burger-berlin': ['print', 'Berlin', 4, 3],
  'beste-cafes-berlin': ['night', 'Berlin', 3, 3],
  'beste-cocktailbars-berlin': ['wide', 'Berlin', 3, 3],
  'beste-japanische-restaurants-berlin': ['night', 'Berlin', 3, 3],
  'beste-weinbars-berlin': ['night', 'Berlin', 3, 3],
  'bester-brunch-berlin': ['night', 'Berlin', 3, 3],
  'essen-trinken-schoeneberg': ['wide', 'Schöneberg', 2, 3],
  'fine-dining-berlin': ['wide', 'Berlin', 1, 3],
  'restaurants-charlottenburg': ['night', 'Charlottenburg', 2, 2],
  'restaurants-kreuzberg': ['night', 'Kreuzberg', 2, 2],
  'restaurants-mitte': ['wide', 'Mitte', 2, 3],
  'restaurants-neukoelln': ['night', 'Neukölln', 2, 2],
  'restaurants-prenzlauer-berg': ['print', 'Prenzlauer Berg', 2, 2],
  'vegane-restaurants-berlin': ['night', 'Berlin', 2, 2],
  'vietnamesische-restaurants-berlin': ['night', 'Berlin', 3, 3],
  'beste-eisdielen-berlin': ['print', 'Berlin', 2, 3],
  'beste-italiener-berlin': ['night', 'Berlin', 2, 2],
  'donuts-berlin': ['wide', 'Berlin', 2, 3],
};

export function magazineEdition(slug: string, title: string, locale: 'de' | 'en') {
  if (!Object.hasOwn(editions, slug)) return;
  const [layout, place, de, en] = editions[slug];
  const words = title.trim().split(/\s+/);
  const end = locale === 'de' ? de : en;
  const intro = words.slice(0, -end).join(' ');
  const accent = words.slice(-end).join(' ');
  // Size the printed lines on the server, before the display font loads.
  const length = Math.max(intro.length / 2, accent.length, ...words.map(word => word.length));
  const size = Math.min(11.6, 166 / Math.max(length, 1));
  return { layout, place, intro, accent, size };
}

export function magazineTitle(title: string) {
  return title.replace(/^Sardinen\.Bar(?=:)/, 'Sardinen Bar');
}

// Full-page paintings include their own type. If the printed details
// change, let the studio supply the cover rather than showing outdated copy.
const march = { de: 'März 2026', en: 'March 2026' };
const june = { de: 'Juni 2026', en: 'June 2026' };
const august = { de: 'August 2026', en: 'August 2026' };
const september = { de: 'September 2026', en: 'September 2026' };
const october = { de: 'Oktober 2026', en: 'October 2026' };
const november = { de: 'November 2026', en: 'November 2026' };
const december = { de: 'Dezember 2026', en: 'December 2026' };

const printed = [
  {
    slug: 'fleischerei-berlin-schnitzel', issue: 43, art: 'rodeo', month: december,
    de: 'Vom Rodeo in die Fleischerei', en: 'From Rodeo to Fleischerei',
  },
  {
    slug: 'bar-basta-berlin-mitte-hip-hop-fleischbaellchen', issue: 42, art: 'basta', month: december,
    de: 'Bar Basta: Hip-Hop und Fleischbällchen', en: 'Bar Basta: Hip-hop and meatballs',
  },
  {
    slug: 'sardinen-bar-berlin-schoeneberg-jahrgangssardinen', issue: 41, art: 'sardinen', month: december,
    de: 'Sardinen Bar: Guter Fisch muss nicht frisch sein', en: 'Sardinen Bar: Good fish doesn’t have to be fresh',
  },
  {
    slug: 'kitten-deli-berlin-hummus-sabich', issue: 40, art: 'kitten', month: december,
    de: 'Kitten Deli und das Brot zum Hummus',
    en: 'Kitten Deli and the bread that goes with the hummus',
  },
  {
    slug: 'peter-schlemihl-berlin-kreuzberg', issue: 39, art: 'himmel', month: december,
    de: 'Himmel und Erde am Chamissoplatz',
    en: 'Heaven and earth on Chamissoplatz',
  },
  {
    slug: 'reuterkiez-essen-neukoelln', issue: 38, art: 'shortbread', month: december,
    de: 'Ein Keks führt durch den Reuterkiez',
    en: 'A shortbread trail through Berlin’s Reuterkiez',
  },
  {
    slug: 'fruehstueck-3000-kreuzberg-chicken', issue: 37, art: 'chicken', month: november,
    de: 'Chicken 3000: Wie das Hähnchen auf die Waffel kam',
    en: 'Chicken 3000: How chicken found its way onto a waffle',
  },
  {
    slug: 'kink-berlin-tatar', issue: 36, art: 'kink', month: november,
    de: 'KINK: Was macht ein Tatar im Ballsaal?',
    en: 'KINK: What\'s a tartare doing in a ballroom?',
  },
  {
    slug: 'hier-saisonkueche-ueber-dem-alten-banktresor', issue: 35, art: 'hier', month: november,
    de: 'hier.: Saisonküche über dem alten Banktresor',
    en: 'hier.: Seasonal lunch above the old bank vault',
  },
  {
    slug: 'ramen-berlin-cocolo-sori-fukagawa-kadewe', issue: 34, art: 'ramen', month: november,
    de: 'Warum eine klare Ramensuppe so kräftig schmecken kann',
    en: 'How a clear bowl of ramen gets so much flavour',
  },
  {
    slug: 'gazzo-pizza-neukoelln', issue: 33, art: 'gazzo', month: october,
    de: 'Gazzo und die zwei Wege der Büffelmilch nach Neukölln',
    en: 'Two routes for buffalo milk to reach Gazzo in Neukölln',
  },
  {
    slug: 'schuesseldienst-schoeneberg', issue: 32, art: 'schuesseldienst', month: october,
    de: 'Warum Felix Mielke in Schöneberg wieder selbst kocht',
    en: 'Why Felix Mielke got back behind the stove in Schöneberg',
  },
  {
    slug: 'essen-torstrasse', issue: 31, art: 'torstrasse', month: october,
    de: 'Torstraße: Vom Pizza-Slice bis zu drei Michelin-Sternen',
    en: 'Torstraße: From pizza slices to three Michelin stars',
  },
  {
    slug: 'restaurants-kantstrasse', issue: 30, art: 'kantstrasse', month: october,
    de: 'Hundert Jahre Kantstraße, erzählt in acht Restaurants',
    en: 'A century of Berlin’s Kantstraße in eight restaurants',
  },
  {
    slug: 'aris-berlin-burger-kreuzberg', issue: 29, art: 'aris', month: october,
    de: 'Ari’s: Ein Stück Amerika, das es so nie gab',
    en: 'Ari’s: A slice of America that never existed',
  },
  {
    slug: 'crapulix-croissant-steglitz', issue: 28, art: 'crapulix', month: september,
    de: 'Crapulix und die Krümel auf dem Weg durch Steglitz',
    en: 'The trail of croissant crumbs from Crapulix in Steglitz',
  },
  {
    slug: 'franzoesische-restaurants-berlin', issue: 27, art: 'bistro', month: september,
    de: 'Bistro-Abende in Berlin: Austern, Wein und noch ein Gang',
    en: 'Bistro nights in Berlin: oysters, wine and one more course',
  },
  {
    slug: 'chinesische-restaurants-berlin', issue: 26, art: 'nudeln', month: september,
    de: 'Berlin zieht Nudeln: Scharfe Schüsseln bei LIU und Wen Cheng',
    en: 'Berlin’s noodle pull: a spicy bowl at LIU or Wen Cheng',
  },
  {
    slug: 'deutsche-restaurants-berlin', issue: 25, art: 'schnitzel', month: september,
    de: 'Schnitzel, Backhendl, noch ein Bier',
    en: 'Schnitzel, fried chicken and another beer',
  },
  {
    slug: 'griechische-restaurants-berlin', issue: 24, art: 'meze', month: september,
    de: 'Griechisch in Berlin: Ein Tisch voller kleiner Teller',
    en: 'Greek Berlin: a table full of small plates',
  },
  {
    slug: 'oesterreichische-restaurants-berlin', issue: 23, art: 'knoedel', month: september,
    de: 'Berlin braucht mehr Knödel',
    en: 'Berlin needs more Knödel',
  },
  {
    slug: 'beste-pizzerien-berlin', issue: 22, art: 'pizza', month: september,
    de: 'Pizza in Berlin – Wer isst den Rand mit?',
    en: 'Eleven Berlin pizzas, from the crust to the last slice',
  },
  {
    slug: 'restaurant-date-berlin', issue: 21, art: 'date', month: september,
    de: 'Ein Tisch für zwei: Date-Abende in Berlin',
    en: 'A table for two: date nights in Berlin',
  },
  {
    slug: 'kolo-coffee-berlin', issue: 20, art: 'kolo', month: august,
    de: 'Kolo Coffee: Wo ich jetzt meinen Kaffee trinke',
    en: 'Kolo Coffee: Where I Drink My Coffee Now',
  },
  {
    slug: 'beste-baeckereien-berlin', issue: 19, art: 'brot', month: august,
    de: 'Berlins Backstuben: Sauerteig, Butter, frühes Aufstehen',
    en: 'Berlin’s bakeries: sourdough, butter and early starts',
  },
  {
    slug: 'beste-burger-berlin', issue: 18, art: 'burger', month: august,
    de: 'Wohin mit den Pommes? Vier Burger in Berlin',
    en: 'Where do the fries go? Four Berlin burgers',
  },
  {
    slug: 'beste-cafes-berlin', issue: 17, art: 'kaffee', month: august,
    de: 'Vierzehn Adressen für Kaffee in Berlin',
    en: 'Fourteen stops for coffee in Berlin',
  },
  {
    slug: 'beste-cocktailbars-berlin', issue: 16, art: 'shaker', month: august,
    de: 'Was Berlin in den Shaker gibt',
    en: 'What goes into a Berlin cocktail',
  },
  {
    slug: 'beste-japanische-restaurants-berlin', issue: 15, art: 'nigiri', month: august,
    de: 'Berlin auf Japanisch: Nigiri, Glut und Ramen',
    en: 'Japanese Berlin: nigiri, charcoal and ramen',
  },
  {
    slug: 'beste-weinbars-berlin', issue: 14, art: 'weinbars', month: august,
    de: 'Berlins Weinbars: Gute Weine und was dazu auf den Tisch kommt',
    en: 'Berlin’s wine bars: what to drink and eat',
  },
  {
    slug: 'bester-brunch-berlin', issue: 13, art: 'brunch', month: august,
    de: 'Kaviar und Turkish Eggs: So frühstückt Berlin',
    en: 'Caviar and Turkish eggs: Berlin does breakfast',
  },
  {
    slug: 'essen-trinken-schoeneberg', issue: 12, art: 'schoeneberg', month: august,
    de: 'Ein Tag in Schöneberg: Kaffee, Hunger, letzter Drink',
    en: 'A day in Schöneberg: coffee, food and a final drink',
  },
  {
    slug: 'fine-dining-berlin', issue: 11, art: 'keramik', month: august,
    de: 'Oukan, Barra, NaNum: Berlins eigenwillige Restaurantküchen',
    en: 'Oukan, Barra, NaNum: Berlin restaurants with a point of view',
  },
  {
    slug: 'restaurants-charlottenburg', issue: 10, art: 'charlottenburg', month: august,
    de: 'Charlottenburg neben der Kantstraße: Udon, Galette, Schnitzel',
    en: 'Charlottenburg beyond Kantstraße: udon, galettes, schnitzel',
  },
  {
    slug: 'restaurants-kreuzberg', issue: 9, art: 'kreuzberg', month: august,
    de: 'Kreuzberg vom ersten Taco bis zum Sonntagsbraten',
    en: 'Seven places to eat in Kreuzberg',
  },
  {
    slug: 'restaurants-mitte', issue: 8, art: 'mitte', month: august,
    de: 'Gut essen in Berlin-Mitte: Restaurants, Cafés und Weinbars',
    en: 'Eating in Berlin-Mitte: restaurants, cafés and wine bars',
  },
  {
    slug: 'restaurants-neukoelln', issue: 7, art: 'neukoelln', month: august,
    de: 'Was wir in Neukölln teilen würden',
    en: 'What to share in Neukölln',
  },
  {
    slug: 'restaurants-prenzlauer-berg', issue: 6, art: 'prenzlauer', month: august,
    de: 'Prenzlauer Berg: Holzofen, Pizza, handgezogene Nudeln',
    en: 'Prenzlauer Berg: wood-fired dinners and hand-pulled noodles',
  },
  {
    slug: 'vegane-restaurants-berlin', issue: 5, art: 'vegan', month: august,
    de: 'Wie Berlin vegan kocht, von der Pizzeria bis zur Sterneküche',
    en: 'Vegan Berlin, from pizza to fine dining',
  },
  {
    slug: 'vietnamesische-restaurants-berlin', issue: 4, art: 'pho', month: august,
    de: 'Phở oder Bánh Mì? Berlin auf Vietnamesisch',
    en: 'Phở or bánh mì? Vietnamese food in Berlin',
  },
  {
    slug: 'beste-eisdielen-berlin', issue: 3, art: 'eis', month: june,
    de: 'Berlin schleckt: Von Pandan bis Büffelmilch',
    en: 'Berlin scoops: from pandan to buffalo-milk soft serve',
  },
  {
    slug: 'beste-italiener-berlin', issue: 2, art: 'pasta', month: june,
    de: 'Pastaküche und Enoteca: Italienische Restaurants in Berlin',
    en: 'Pasta kitchens and wine bars: Italian restaurants in Berlin',
  },
  {
    slug: 'donuts-berlin', issue: 1, art: 'donut', month: march,
    de: 'Brammibal’s und Atelier Dough: Zwei Ideen vom guten Donut',
    en: 'Brammibal’s and Atelier Dough: two takes on a good donut',
  },
];

export function printedEdition(slug: string, title: string, locale: 'de' | 'en', issue: number | null | undefined, month: string) {
  const cover = printed.find(item => item.slug === slug);
  if (cover && issue === cover.issue && month === cover.month[locale]
    && magazineTitle(title) === cover[locale]) {
    return `${cover.art}-${locale}`;
  }
}

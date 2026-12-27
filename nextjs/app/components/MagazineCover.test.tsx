import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CUTOUT_LOOKS, PHOTO_LOOKS, type CoverData, type CoverLook } from '@/lib/magazineCover';
import MagazineCover, { formatMonth } from './MagazineCover';

const title = 'Burger in Berlin: 6 Buden für verschiedene Lebenslagen';
const base = {
  title,
  image: 'https://cdn.sanity.io/images/p/d/burger-1600x1280.jpg?w=800',
  issue: 20,
  date: '2026-08-26',
  locale: 'de' as const,
  sizes: '300px',
};
const dish: CoverData = {
  dish: true,
  cutout: 'https://cdn.sanity.io/images/p/d/cut-1600x1280.png',
  cutoutWidth: 1600,
  cutoutHeight: 1280,
  box: { x: 0.19, y: 0.23, w: 0.6, h: 0.55 },
  palette: { dominant: { background: '#ddd', foreground: '#000' }, dark: '#5a4a3a', light: '#ddd' },
};

const render = (props: Partial<Parameters<typeof MagazineCover>[0]> = {}) =>
  renderToStaticMarkup(<MagazineCover {...base} {...props} />);
const as = (look: CoverLook) => render({ cover: { ...dish, look } });

describe('MagazineCover', () => {
  it.each([...PHOTO_LOOKS, ...CUTOUT_LOOKS])('%s carries the whole headline as text', (look) => {
    const html = as(look);
    expect(html).toContain(`data-cover-look="${look}"`);
    expect(html).toContain(`>${title}<`);
  });

  it.each([...PHOTO_LOOKS, ...CUTOUT_LOOKS])('%s keeps every image silent', (look) => {
    for (const img of as(look).match(/<img[^>]*>/g) ?? []) expect(img).toContain('alt=""');
  });

  it('crops the cut-out to the dish for the cut-out looks', () => {
    expect(as('still')).toContain('rect=304,294,960,704');
    expect(as('perfect')).toContain('rect=304,294,960,704');
  });

  it('lays photo and cut-out over each other in front of the logo', () => {
    const html = as('front');
    expect(html).toContain('cut-1600x1280.png?w=');
    expect(html).toContain('burger-1600x1280.jpg?w=');
  });

  it('tints the LOVE logo from the photo', () => {
    expect(as('love')).toContain('--fill:#5a4a3a');
  });

  it('sets the plate headline straight, not round a circle', () => {
    const html = as('plate');
    expect(html).not.toContain('<svg');
    expect(html).toContain('Magazin · Issue 20 · August 2026');
    expect(render({ cover: { look: 'plate' }, locale: 'en' })).toContain('Magazine · Issue 20');
  });

  it('prints the issue and month, never the full date', () => {
    const html = as('field');
    expect(html).toContain('Issue 20');
    expect(html).toContain('August 2026');
    expect(html).not.toContain('26. August');
  });

  it('falls back to a photo look when a cut-out look has nothing cut out', () => {
    expect(render({ cover: { look: 'still' } })).not.toContain('data-cover-look="still"');
  });

  it('loads the page lead at once', () => {
    const html = render({ priority: true });
    expect(html).toContain('fetchPriority="high"');
    expect(html).toContain('loading="eager"');
  });

  it('keeps a small real photo in the initial HTML for later issues', () => {
    const html = render({ cover: { look: 'silver' } });
    expect(html).toContain('w=160&amp;h=213');
    expect(html).not.toContain('srcSet=');
  });

  it('embeds a preview behind photos and keeps transparent cutouts clear', () => {
    const lqip = 'data:image/jpeg;base64,abc';
    expect(render({ cover: { lqip, look: 'silver' } })).toContain(lqip);
    expect(render({ cover: { ...dish, lqip, look: 'paper' } })).not.toContain(lqip);
  });

  it('keeps the preview aligned with the off-center photo', () => {
    const html = render({ cover: { ...dish, look: 'beauty', lqip: 'data:image/jpeg;base64,abc' } });
    expect(html).toContain('background-position:49% 50.5%');
    expect(html).toContain('object-position:49% 50.5%');
  });

  it('downloads the visible portrait crop instead of hidden landscape pixels', () => {
    const html = render({ priority: true, cover: { look: 'silver' }, widths: [300, 600] });
    expect(html).toContain('w=300&amp;h=400&amp;fit=crop&amp;crop=center');
    expect(html).toContain('w=600&amp;h=800&amp;fit=crop&amp;crop=center');
    expect(html).toContain('sizes="300px"');
  });

  it('keeps the uncropped source for the art-directed beauty zoom', () => {
    expect(render({ cover: { ...dish, look: 'beauty' } })).not.toContain('fit=crop');
  });

  it('crops a centered beauty zoom while retaining its extra resolution', () => {
    const html = render({ priority: true, cover: { look: 'beauty' }, widths: [300, 600] });
    expect(html).toContain('w=480&amp;h=640&amp;fit=crop');
    expect(html).toContain('sizes="calc(300px * 1.6)"');
    expect(html).toContain('scale:1.6');
  });

  it("waits with its images when it is not the page's lead", () => {
    const html = render({ cover: dish });
    expect(html).not.toContain('loading="eager"');
    expect(html).toContain('fetchPriority="low"');
    expect(html).not.toContain('fetchPriority="high"');
  });

  it.each(['de', 'en'] as const)('uses the localized artwork only for its printed edition in %s', locale => {
    const title = locale === 'de' ? 'Vom Rodeo in die Fleischerei' : 'From Rodeo to Fleischerei';
    const issue = { title, slug: 'fleischerei-berlin-schnitzel', issue: 43, date: '2026-12-10', locale };
    const preview = render(issue);
    expect(preview).toContain(`/pics/magazine/gouache-rodeo-${locale}-240.webp`);
    expect(preview).not.toContain('srcSet=');
    expect(preview).not.toContain('480.webp');
    const html = render({ ...issue, priority: true });
    expect(html).toContain(`/pics/magazine/gouache-rodeo-${locale}-480.webp`);
    expect(html).toContain(`>${title}<`);
    expect(html).toContain('fetchPriority="high"');
    for (const change of [{ issue: 44 }, { title: 'Update' }, { date: '2027-01-02' }]) {
      expect(render({ ...issue, ...change })).not.toContain('rodeo-');
    }
  });

  it.each([
    [40, 'kitten-deli-berlin-hummus-sabich', 'Kitten Deli und das Brot zum Hummus', 'kitten', '2026-12-03'],
    [39, 'peter-schlemihl-berlin-kreuzberg', 'Himmel und Erde am Chamissoplatz', 'himmel', '2026-12-03'],
    [38, 'reuterkiez-essen-neukoelln', 'Ein Keks führt durch den Reuterkiez', 'shortbread', '2026-12-03'],
    [37, 'fruehstueck-3000-kreuzberg-chicken', 'Chicken 3000: Wie das Hähnchen auf die Waffel kam', 'chicken', '2026-11-12'],
    [36, 'kink-berlin-tatar', 'KINK: Was macht ein Tatar im Ballsaal?', 'kink', '2026-11-12'],
    [35, 'hier-saisonkueche-ueber-dem-alten-banktresor', 'hier.: Saisonküche über dem alten Banktresor', 'hier', '2026-11-12'],
    [34, 'ramen-berlin-cocolo-sori-fukagawa-kadewe', 'Warum eine klare Ramensuppe so kräftig schmecken kann', 'ramen', '2026-11-12'],
    [33, 'gazzo-pizza-neukoelln', 'Gazzo und die zwei Wege der Büffelmilch nach Neukölln', 'gazzo', '2026-10-12'],
    [32, 'schuesseldienst-schoeneberg', 'Warum Felix Mielke in Schöneberg wieder selbst kocht', 'schuesseldienst', '2026-10-12'],
    [31, 'essen-torstrasse', 'Torstraße: Vom Pizza-Slice bis zu drei Michelin-Sternen', 'torstrasse', '2026-10-12'],
    [30, 'restaurants-kantstrasse', 'Hundert Jahre Kantstraße, erzählt in acht Restaurants', 'kantstrasse', '2026-10-12'],
    [29, 'aris-berlin-burger-kreuzberg', 'Ari’s: Ein Stück Amerika, das es so nie gab', 'aris', '2026-10-12'],
    [28, 'crapulix-croissant-steglitz', 'Crapulix und die Krümel auf dem Weg durch Steglitz', 'crapulix', '2026-09-25'],
    [27, 'franzoesische-restaurants-berlin', 'Bistro-Abende in Berlin: Austern, Wein und noch ein Gang', 'bistro', '2026-09-21'],
    [26, 'chinesische-restaurants-berlin', 'Berlin zieht Nudeln: Scharfe Schüsseln bei LIU und Wen Cheng', 'nudeln', '2026-09-21'],
    [25, 'deutsche-restaurants-berlin', 'Schnitzel, Backhendl, noch ein Bier', 'schnitzel', '2026-09-21'],
    [24, 'griechische-restaurants-berlin', 'Griechisch in Berlin: Ein Tisch voller kleiner Teller', 'meze', '2026-09-21'],
    [23, 'oesterreichische-restaurants-berlin', 'Berlin braucht mehr Knödel', 'knoedel', '2026-09-21'],
    [22, 'beste-pizzerien-berlin', 'Pizza in Berlin – Wer isst den Rand mit?', 'pizza', '2026-09-01'],
    [21, 'restaurant-date-berlin', 'Ein Tisch für zwei: Date-Abende in Berlin', 'date', '2026-09-01'],
    [20, 'kolo-coffee-berlin', 'Kolo Coffee: Wo ich jetzt meinen Kaffee trinke', 'kolo', '2026-08-27'],
    [19, 'beste-baeckereien-berlin', 'Berlins Backstuben: Sauerteig, Butter, frühes Aufstehen', 'brot', '2026-08-26'],
    [18, 'beste-burger-berlin', 'Wohin mit den Pommes? Vier Burger in Berlin', 'burger', '2026-08-26'],
    [17, 'beste-cafes-berlin', 'Vierzehn Adressen für Kaffee in Berlin', 'kaffee', '2026-08-26'],
    [16, 'beste-cocktailbars-berlin', 'Was Berlin in den Shaker gibt', 'shaker', '2026-08-26'],
    [15, 'beste-japanische-restaurants-berlin', 'Berlin auf Japanisch: Nigiri, Glut und Ramen', 'nigiri', '2026-08-26'],
    [14, 'beste-weinbars-berlin', 'Berlins Weinbars: Gute Weine und was dazu auf den Tisch kommt', 'weinbars', '2026-08-26'],
    [13, 'bester-brunch-berlin', 'Kaviar und Turkish Eggs: So frühstückt Berlin', 'brunch', '2026-08-26'],
    [12, 'essen-trinken-schoeneberg', 'Ein Tag in Schöneberg: Kaffee, Hunger, letzter Drink', 'schoeneberg', '2026-08-26'],
    [11, 'fine-dining-berlin', 'Oukan, Barra, NaNum: Berlins eigenwillige Restaurantküchen', 'keramik', '2026-08-26'],
    [10, 'restaurants-charlottenburg', 'Charlottenburg neben der Kantstraße: Udon, Galette, Schnitzel', 'charlottenburg', '2026-08-26'],
    [9, 'restaurants-kreuzberg', 'Kreuzberg vom ersten Taco bis zum Sonntagsbraten', 'kreuzberg', '2026-08-26'],
    [8, 'restaurants-mitte', 'Gut essen in Berlin-Mitte: Restaurants, Cafés und Weinbars', 'mitte', '2026-08-26'],
    [7, 'restaurants-neukoelln', 'Was wir in Neukölln teilen würden', 'neukoelln', '2026-08-26'],
    [6, 'restaurants-prenzlauer-berg', 'Prenzlauer Berg: Holzofen, Pizza, handgezogene Nudeln', 'prenzlauer', '2026-08-26'],
    [5, 'vegane-restaurants-berlin', 'Wie Berlin vegan kocht, von der Pizzeria bis zur Sterneküche', 'vegan', '2026-08-26'],
    [4, 'vietnamesische-restaurants-berlin', 'Phở oder Bánh Mì? Berlin auf Vietnamesisch', 'pho', '2026-08-26'],
    [3, 'beste-eisdielen-berlin', 'Berlin schleckt: Von Pandan bis Büffelmilch', 'eis', '2026-06-07'],
    [2, 'beste-italiener-berlin', 'Pastaküche und Enoteca: Italienische Restaurants in Berlin', 'pasta', '2026-06-07'],
    [1, 'donuts-berlin', 'Brammibal’s und Atelier Dough: Zwei Ideen vom guten Donut', 'donut', '2026-03-12'],
  ] as const)('uses the German print for issue %i only with matching metadata', (issue, slug, title, art, date) => {
    const props = { issue, slug, title, date, loading: 'lazy' as const };
    const html = render(props);
    for (const width of [240, 480, 840]) {
      expect(html).toContain(`/pics/magazine/gouache-${art}-de-${width}.webp`);
    }
    expect(html).toContain(`>${title}<`);
    for (const change of [{ locale: 'en' as const }, { date: '2025-08-10' }, { issue: issue + 1 }, { title: 'Update' }]) {
      expect(render({ ...props, ...change })).not.toContain('gouache-');
    }
  });

  it.each([
    [40, 'kitten-deli-berlin-hummus-sabich', 'Kitten Deli and the bread that goes with the hummus', 'kitten', '2026-12-03'],
    [1, 'donuts-berlin', 'Brammibal’s and Atelier Dough: two takes on a good donut', 'donut', '2026-03-12'],
  ] as const)('uses the English artwork for archive issue %i', (issue, slug, title, art, date) => {
    const props = { issue, slug, title, date, locale: 'en' as const, loading: 'lazy' as const };
    const html = render(props);
    for (const width of [240, 480, 840]) {
      expect(html).toContain(`/pics/magazine/gouache-${art}-en-${width}.webp`);
    }
    expect(render({ ...props, locale: 'de' })).not.toContain('gouache-');
    expect(render({ ...props, title: 'Update' })).not.toContain('gouache-');
  });

  it('marks itself for MagazineLink', () => {
    expect(render()).toContain('data-magazine-cover=""');
  });

  it('formats the month in the page language and skips bad dates', () => {
    expect(formatMonth('2026-09-01', 'en')).toBe('September 2026');
    expect(formatMonth('2026-07-14', 'de')).toBe('Juli 2026');
    expect(formatMonth('kein Datum', 'de')).toBe('');
    expect(formatMonth(null, 'de')).toBe('');
  });
});

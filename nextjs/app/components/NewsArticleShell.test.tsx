// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { MapMustEat, NewsArticle, PortableTextBlock } from '@/lib/types';
import { addArticleMustEats } from '@/lib/article-must-eats';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: () => {}, prefetch: () => {} }),
}));
vi.mock('@/app/components/SiteFooter', () => ({ default: () => <footer role="contentinfo" /> }));

import NewsArticleShell from '@/app/components/NewsArticleShell';

const para = (text: string, key = text.slice(0, 8)): PortableTextBlock =>
  ({
    _type: 'block',
    _key: key,
    style: 'normal',
    children: [{ _type: 'span', text }],
  }) as unknown as PortableTextBlock;

const h2 = (text: string): PortableTextBlock =>
  ({
    _type: 'block',
    _key: `h-${text}`,
    style: 'h2',
    children: [{ _type: 'span', text }],
  }) as unknown as PortableTextBlock;

const mustEat = (restaurantName: string, restaurantSlug?: string): PortableTextBlock =>
  ({
    _type: 'mustEatCard',
    _key: `me-${restaurantName}`,
    mustEatId: `id-${restaurantName}`,
    restaurantName,
    restaurantSlug,
    district: 'Schöneberg',
  }) as unknown as PortableTextBlock;

const spot = (restaurantName: string, restaurantSlug: string): PortableTextBlock =>
  ({
    _type: 'spotCard',
    _key: `spot-${restaurantSlug}`,
    restaurantName,
    restaurantSlug,
    district: 'Kreuzberg',
    cuisineType: 'Ice Cream',
  }) as unknown as PortableTextBlock;

function render(content: PortableTextBlock[], over: Partial<NewsArticle> = {}): string {
  return renderToStaticMarkup(
    <NewsArticleShell
      article={{
        _id: 'news-1',
        slug: 'doener',
        title: 'Döner in Berlin',
        titleDe: 'Döner in Berlin',
        date: '2026-04-24',
        content,
        contentDe: content,
        ...over,
      }}
      locale="de"
      isActive
    />
  );
}

describe('NewsArticleShell', () => {
  const opening = 'Ich bin in Berlin aufgewachsen.';

  it('drops the lede when the excerpt repeats the opening paragraph', () => {
    const html = render([para(opening)], { excerptDe: opening, excerpt: opening });
    // The opening survives once — as the article's first paragraph, not twice.
    expect(html.split(opening)).toHaveLength(2);
  });

  it('ignores punctuation and case when comparing lede and opening', () => {
    const html = render([para('„Döner ist Berlin“ — sagen sie.')], {
      excerptDe: 'Döner ist Berlin - sagen sie',
      excerpt: 'Döner ist Berlin - sagen sie',
    });
    expect(html).not.toContain('Döner ist Berlin - sagen sie');
  });

  it('keeps a lede that actually says something else', () => {
    const html = render([para(opening)], {
      excerptDe: 'Fünf Läden, kein Ranking.',
      excerpt: 'Fünf Läden, kein Ranking.',
    });
    expect(html).toContain('Fünf Läden, kein Ranking.');
  });

  // Kolo: the excerpt keeps the first two sentences, drops the third and
  // stitches the next paragraph on. Not a prefix of either one — but the reader
  // sees the same opening twice.
  it('drops a lede that only rewrites the opening', () => {
    const excerpt =
      'Ich trinke zwei Cappuccino am Tag. Einen morgens, einen mittags. ' +
      'Und trotzdem hat mich neulich ein Laden in der Brunnenstraße kalt erwischt.';
    const html = render(
      [
        para(
          'Ich trinke zwei Cappuccino am Tag. Einen morgens, einen mittags. Dazwischen, ' +
            'wenn der Tag es gut meint, ein Filterkaffee. Man kann also sagen: Ich habe Vergleichswerte.'
        ),
        para('Und trotzdem hat mich neulich ein Laden in der Brunnenstraße kalt erwischt.'),
      ],
      { excerptDe: excerpt, excerpt }
    );
    expect(html).not.toContain('Einen morgens, einen mittags. Und trotzdem');
  });

  // Türkisch: the opening sentence is repeated word for word, then the teaser
  // goes its own way. The dash does not end that sentence — the whole clause is
  // one thought, and the lede sits inside it.
  it("drops a lede that opens on the article's opening sentence", () => {
    const excerpt =
      'Berlin ohne türkische Küche ist nicht denkbar. Aber zwischen Döner-Buden und ' +
      'Touristen-Grills gibt es Adressen, die das Handwerk wirklich ernst nehmen.';
    const html = render(
      [
        para(
          'Berlin ohne türkische Küche ist nicht denkbar – die Stadt hat den Döner im Brot ' +
            'groß gemacht und isst ihn millionenfach.'
        ),
      ],
      { excerptDe: excerpt, excerpt }
    );
    expect(html).not.toContain('Aber zwischen Döner-Buden');
  });

  // Donuts EN: same sentence, two words swapped. Still the same opening.
  it('drops a lede whose opening sentence was only reworded', () => {
    const excerpt = "You know what a donut is before you've ever eaten one.";
    const html = render(
      [
        para(
          "You know the donut long before you've ever eaten one. Homer Simpson turned it into an icon."
        ),
      ],
      { excerptDe: excerpt, excerpt }
    );
    expect(html).not.toContain('You know what a donut is');
  });

  // Pizza: the article opens on a short sentence, and the lede welds it to the
  // next one. From the lede's side that is a small overlap — but the article's
  // opening sentence sits at the lede's start word for word.
  it("drops a lede that welds the article's short opening sentence to the next", () => {
    const excerpt =
      'Berlin hat kein Pizza-Problem, sondern das gegenteilige: es gibt verdammt viel gute Pizza. ' +
      'Fünf Pizzerien für fünf verschiedene Überzeugungen — von Sauerteig bis NY-Slice.';
    const html = render(
      [
        para(
          'Berlin hat kein Pizza-Problem. Berlin hat inzwischen eher das gegenteilige Problem: ' +
            'Es gibt verdammt viel gute Pizza.'
        ),
        para('Vor ein paar Jahren reichte ein Holzofen aus Neapel.'),
      ],
      { excerptDe: excerpt, excerpt }
    );
    expect(html).not.toContain('Fünf Pizzerien für fünf');
  });

  // Fine Dining: the lede opens on its own words and only closes on the
  // article's opening sentence, after a colon of its own. That is a lede.
  it("keeps a lede that closes on the article's opening sentence", () => {
    const excerpt =
      'Ein Stern über eng gestellten Tischen, ein Menü ohne Pfeffer und Olivenöl, ein Grill ' +
      'als ganzes Konzept: Berlins Spitzenküche hat aufgehört, sich zu benehmen.';
    const html = render(
      [
        para(
          'Berlins Spitzenküche hat aufgehört, sich zu benehmen. Das Haus mit Stern und grünem ' +
            'Stern an der Torstraße stellt seine Tische eng und ohne Decken.'
        ),
      ],
      { excerptDe: excerpt, excerpt }
    );
    expect(html).toContain('Ein Stern über eng gestellten Tischen');
  });

  // Neukölln: the teaser lists what the paragraph lists, so they share plenty of
  // words — but it opens on its own sentence and earns its place.
  it("keeps a lede that shares the body's vocabulary but opens on its own", () => {
    const excerpt =
      'Zwei Michelin-Sterne in der Friedelstraße, ein Bib-Gourmand-Tresen in der ' +
      'Okerstraße und Knödel im Reuterkiez: Kein Bezirk isst wie Neukölln.';
    const html = render(
      [
        para(
          'Kein Berliner Bezirk hat sich kulinarisch so bewegt wie Neukölln: Aus dem Viertel ' +
            'der Spätis ist die dichteste Restaurant-Landschaft der Stadt geworden — mit zwei ' +
            'Michelin-Sternen in der Friedelstraße und einem Bib-Gourmand-Tresen in der Okerstraße.'
        ),
      ],
      { excerptDe: excerpt, excerpt }
    );
    expect(html).toContain('Zwei Michelin-Sterne in der Friedelstraße');
  });

  // Only the openings are compared: a teaser may close on a phrase it borrows
  // from further down the paragraph without losing the lede.
  it('keeps a lede that opens differently but quotes the body later', () => {
    const excerpt = 'Wir ranken keine Burger — das ist wie ein Ranking der eigenen Freunde.';
    const html = render(
      [
        para(
          'Jede Stadt hat ihre Glaubenskriege. Berlin streitet über Burger. Wir steigen aus: ' +
            'Ein Burger-Ranking ist ungefähr so sinnvoll wie ein Ranking der eigenen Freunde.'
        ),
      ],
      { excerptDe: excerpt, excerpt }
    );
    expect(html).toContain('Wir ranken keine Burger');
  });

  it('names each must-eat band after its restaurant so two never read alike', () => {
    const html = render([mustEat('Hasir'), mustEat('Bursa Uludağ Kebapçısı')]);
    expect(html).toContain('Hasir');
    // normalizeName strips the diacritics the display font can't render.
    expect(html).toContain('Bursa Uludag Kebapcisi');
  });

  it('links a must-eat band to its detail, then the spot, then the overview', () => {
    const withoutCard = (slug?: string) =>
      ({ ...mustEat('Hasir', slug), mustEatId: undefined }) as unknown as PortableTextBlock;
    expect(render([mustEat('Hasir', 'hasir')])).toContain('href="/map?me=id-Hasir"');
    expect(render([withoutCard('hasir')])).toContain('href="/map?r=hasir"');
    expect(render([withoutCard()])).toContain('href="/must-eats"');
  });

  it('sends the spot name, photo and metadata to the spot page', () => {
    const html = render([{ ...spot('Spumante', 'spumante'), restaurantPhoto: '/foto.jpg' }]);
    expect(html.match(/href="\/restaurant\/spumante"/g)).toHaveLength(1);
    expect(html).not.toContain('/map?r=spumante');
    const body = document.createElement('div');
    body.innerHTML = html;
    const links = [...body.querySelectorAll('a[href="/restaurant/spumante"]')];
    expect(links[0].textContent).toContain('Spumante');
    expect(links[0].querySelector('img')).not.toBeNull();
    for (const link of links) expect(link.getAttribute('rel') ?? '').not.toContain('nofollow');
  });

  it('uses the first unused gallery image for a repeated hero, with its own alt text and credit', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      { ...spot('Kitten Deli', 'kitten-deli'), restaurantPhoto: '/deli.jpg?w=600', restaurantGallery: [
        { imageUrl: '/deli.jpg?rect=1,2,3,4' },
        { imageUrl: '/sabich.jpg?w=800' },
        { imageUrl: '/hummus.jpg?w=800', alt: 'Hummus', credit: 'Foto: Anna', creditUrl: 'https://example.org/photo' },
        { imageUrl: '/pita.jpg' },
      ] },
      { _type: 'image', imageUrl: '/sabich.jpg?w=1400' },
      { ...spot('Bari', 'bari'), restaurantPhoto: '/bar.jpg', restaurantGallery: [{ imageUrl: '/other.jpg' }] },
    ], { imageUrl: '/deli.jpg?w=1600' });
    const card = body.querySelector('[data-article-spot="kitten-deli"]')!;
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/hummus.jpg?w=800');
    expect(card.querySelector('img')?.alt).toBe('Hummus');
    expect(card.querySelector('figcaption a')?.getAttribute('href')).toBe('https://example.org/photo');
    expect(body.querySelector('[data-article-spot="bari"] img')?.getAttribute('src')).toBe('/bar.jpg');
  });

  it('uses a gallery asset only once and keeps the initial if there is no other photo', () => {
    const body = document.createElement('div');
    const photos = { restaurantPhoto: '/table.jpg', restaurantGallery: [{ imageUrl: '/hummus.jpg' }] };
    body.innerHTML = render([
      { _type: 'image', imageUrl: '/table.jpg?w=1400' },
      { ...spot('Deli', 'deli'), ...photos },
      { ...spot('Bari', 'bari'), ...photos },
    ]);
    expect(body.querySelector('[data-article-spot="deli"] img')?.getAttribute('src')).toBe('/hummus.jpg');
    expect(body.querySelector('[data-article-spot="bari"] img')).toBeNull();
    expect(body.querySelector('[data-article-spot="bari"] [aria-hidden]')?.textContent).toBe('B');
  });

  it('keeps the closing image of a single portrait when there is no alternative', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      { ...spot('Gazzo', 'gazzo'), restaurantPhoto: '/pizza.jpg?w=800' },
    ], { imageUrl: '/pizza.jpg?w=1600', alt: 'Pizza bei Gazzo' });
    expect(body.querySelector('[data-article-spot] img')?.getAttribute('alt')).toBe('Pizza bei Gazzo');
  });

  it('keeps editorial images and credits in either order and links the spot only once', () => {
    const photo = { _type: 'image', imageUrl: '/ottenthal.jpg?w=1400', credit: 'Foto: Ottenthal' };
    const link = { ...spot('Ottenthal', 'ottenthal'), restaurantPhoto: '/ottenthal.jpg?w=600&fit=crop' };
    for (const blocks of [[photo, para('Schnitzel'), link], [link, para('Schnitzel'), photo]]) {
      const body = document.createElement('div');
      body.innerHTML = render(blocks);
      expect(body.querySelectorAll('[data-article-content] img')).toHaveLength(1);
      expect(body.querySelector('figcaption')?.textContent).toBe(photo.credit);
      expect(body.querySelectorAll('a[href="/restaurant/ottenthal"]')).toHaveLength(1);
    }
  });

  it('keeps alt text and credit but omits the editorial caption on a spot photo', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      para('Brot.'),
      { _type: 'image', imageUrl: '/deli.jpg?w=1400', alt: 'Tisch im Deli', caption: 'Sabich.', credit: 'Foto: Anna' },
      { ...para('Fazit.'), style: 'conclusion' },
      { ...spot('Kitten Deli', 'kitten-deli'), restaurantPhoto: '/deli.jpg?w=600' },
    ]);
    const link = body.querySelector('[data-article-spot] a')!;
    expect(link.getAttribute('href')).toBe('/restaurant/kitten-deli');
    expect(link.querySelector('img')?.alt).toBe('Tisch im Deli');
    expect(link.hasAttribute('data-spot-card')).toBe(true);
    expect(link.querySelector('.et-label')?.textContent).toBe('Kitten Deli');
    expect(link.textContent).toContain('Kitten Deli');
    expect(link.textContent).toContain('Kreuzberg');
    expect(link.querySelector('img[src*="card-back"]')).toBeNull();
    expect(link.querySelector('svg')).toBeNull();
    expect(link.closest('aside')).toBeNull();
    expect(link.closest('figure')?.querySelector('figcaption')?.textContent).toBe('Foto: Anna');
    expect(body.querySelector('[data-article-spot]')?.textContent).not.toContain('Sabich.');
    expect(body.querySelectorAll('[data-article-content] img')).toHaveLength(1);
  });

  it('keeps an image pair together and puts the card next to prose', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      para('Hier gibt es Kaffee.'),
      { _type: 'image', imageUrl: '/one.jpg' },
      { _type: 'image', imageUrl: '/two.jpg' },
      mustEat('Kolo', 'kolo'),
    ]);
    expect(body.querySelector('[data-article-image-row]')?.querySelectorAll('img')).toHaveLength(2);
    expect(body.querySelector('a[href="/map?me=id-Kolo"]')?.previousElementSibling?.tagName).toBe('P');
  });

  it('keeps the caption on a repeated hero and shows a distinct spot photo', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      { _type: 'image', imageUrl: '/room.jpg?w=700', caption: 'Der Gastraum.' },
      { ...spot('Kolo', 'kolo'), restaurantPhoto: '/coffee.jpg' },
    ], { imageUrl: '/room.jpg?w=900' });
    expect(body.querySelector('header')?.textContent).toContain('Der Gastraum.');
    expect(body.querySelectorAll('[data-article-content] img')).toHaveLength(1);
    expect(body.querySelector('[data-article-spot] img')?.getAttribute('src')).toBe('/coffee.jpg');
  });

  it('shows the price without repeating Must Eats from earlier paragraphs', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      para('Kaffee.'), mustEat('Kolo', 'kolo'), para('Noch mehr Kaffee.'),
      { ...mustEat('Kolo', 'kolo'), _key: 'repeat' },
      para('Und dazu.'),
      { ...spot('Kolo', 'kolo'), priceRange: { min: 10, max: 20 } },
    ]);
    const link = body.querySelector('[data-spot-card]')!;
    expect(link.querySelectorAll('img[src*="card-back"]')).toHaveLength(0);
    expect(link.textContent).toMatch(/10–20\s+€/);
  });

  it('omits the small backs when the large cards come directly before the spot', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      mustEat('Kolo', 'kolo'),
      { ...mustEat('Kolo', 'kolo'), _key: 'second', mustEatId: 'second' },
      spot('Kolo', 'kolo'),
    ]);
    const group = body.querySelector('[data-article-spot="kolo"]')!;
    expect(group.querySelectorAll('[data-article-card-state]')).toHaveLength(2);
    expect(group.querySelectorAll('[data-spot-card] img[src*="card-back"]')).toHaveLength(0);
  });

  it('only labels the attached card when a different Must Eat occurs elsewhere', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      mustEat('Comedor', 'comedor'),
      { ...mustEat('Comedor', 'comedor'), _key: 'other', mustEatId: 'other' },
      para('Noch ein Gericht.'),
      spot('Comedor', 'comedor'),
      { ...mustEat('Comedor', 'comedor'), _key: 'repeat' },
    ]);
    const group = body.querySelector('[data-article-spot="comedor"]')!;
    expect(group.querySelectorAll('[data-article-card-state]')).toHaveLength(1);
    expect(group.querySelectorAll('[data-spot-card] img[src*="card-back"]')).toHaveLength(0);
    expect(group.querySelectorAll('.et-label-must-eat')).toHaveLength(1);
  });

  it('groups matching cards as separate links and leaves unrelated Must Eats independent', () => {
    const body = document.createElement('div');
    body.innerHTML = render([
      spot('Comedor', 'comedor'), mustEat('Comedor', 'comedor'),
      { ...mustEat('Comedor', 'comedor'), _key: 'second', mustEatId: 'second' },
      mustEat('Kolo', 'kolo'),
    ]);
    const group = body.querySelector('[data-article-spot="comedor"]')!;
    expect(group.querySelectorAll('a')).toHaveLength(3);
    expect(group.querySelectorAll('[data-spot-card] img[src*="card-back"]')).toHaveLength(0);
    expect(group.querySelectorAll('[data-article-card-state]')).toHaveLength(2);
    expect(group.textContent).not.toContain('Zum Must Eat');
    expect(group.querySelector('a[href="/map?me=id-Kolo"]')).toBeNull();
    expect(body.querySelector('a[href="/map?me=id-Kolo"]')).not.toBeNull();
    expect(body.querySelector('.et-district-map a')?.getAttribute('href')).toBe('/map');
  });

  it('nofollows the must-eat map link with its card query', () => {
    const body = document.createElement('div');
    body.innerHTML = render([mustEat('Hasir', 'hasir')]);
    const link = body.querySelector('a[href="/map?me=id-Hasir"]')!;
    expect(link.getAttribute('rel')).toBe('nofollow');
  });

  it('puts each spot description before its spot card and before the next heading', () => {
    const html = render([
      h2('Bonvivant'),
      spot('Bonvivant', 'bonvivant'),
      para('Bonvivant erster Absatz.'),
      para('Bonvivant zweiter Absatz.'),
      h2('Double Eye'),
      spot('Double Eye', 'double-eye'),
      para('Double Eye Beschreibung.'),
    ]);
    const body = document.createElement('div');
    body.innerHTML = html;
    const reading = body.querySelector('[data-article-content]')!;
    const text = reading.textContent!;
    expect(text.indexOf('Bonvivant erster Absatz.')).toBeLessThan(text.indexOf('Bonvivant zweiter Absatz.'));
    const firstSpot = reading.querySelector('a[href="/restaurant/bonvivant"]')!;
    const secondHeading = reading.querySelectorAll('h2')[1];
    const paragraphs = reading.querySelectorAll('p');
    expect(paragraphs[1].compareDocumentPosition(firstSpot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(firstSpot.compareDocumentPosition(secondHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const secondSpot = reading.querySelector('a[href="/restaurant/double-eye"]')!;
    expect(paragraphs[2].compareDocumentPosition(secondSpot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps descriptions before spot photos when automatic must eats are attached', () => {
    const blocks = addArticleMustEats([
      h2('Bonvivant'), spot('Bonvivant', 'bonvivant'), para('Die Beschreibung des Spots.'),
      h2('Double Eye'), spot('Double Eye', 'double-eye'), para('Die nächste Adresse.'),
    ], [{ _id: 'bonvivant-card', restaurant: { name: 'Bonvivant', slug: 'bonvivant' } } as MapMustEat]);
    const body = document.createElement('div');
    body.innerHTML = render(blocks);
    const reading = body.querySelector('[data-article-content]')!;
    const description = [...reading.querySelectorAll('p')].find(p => p.textContent === 'Die Beschreibung des Spots.')!;
    const spotLink = reading.querySelector('a[href="/restaurant/bonvivant"]')!;
    const mustEat = reading.querySelector('[aria-label="Must Eat bei Bonvivant ansehen"]')!;
    expect(description.compareDocumentPosition(mustEat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(spotLink.compareDocumentPosition(mustEat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(spotLink.closest('[data-article-spot]')?.contains(mustEat)).toBe(true);
    expect(body.querySelector('a[href="#bonvivant"]')).not.toBeNull();
  });

  it('keeps narrative cards in their authored position', () => {
    const html = render([
      h2('Ein Nachmittag im Kiez'),
      para('Vor dem Kaffee.'),
      spot('Double Eye', 'double-eye'),
      para('Nach dem Kaffee.'),
    ]);
    const text = html.slice(html.indexOf('data-article-content'));
    expect(text.indexOf('Vor dem Kaffee.')).toBeLessThan(text.indexOf('/restaurant/double-eye'));
    expect(text.indexOf('/restaurant/double-eye')).toBeLessThan(text.indexOf('Nach dem Kaffee.'));
  });

  it('lists the spots of a guide under the head, by name, each a jump', () => {
    const conclusion = {
      _type: 'block',
      _key: 'fazit',
      style: 'conclusion',
      markDefs: [],
      children: [{ _type: 'span', _key: 'f', text: 'Fünf Pizzen, fünf Wege' }],
    } as unknown as PortableTextBlock;
    const html = render([
      h2('Saucen'),
      spot('Spumante', 'spumante'),
      h2('Kolo Coffee – Mikrorösterei mit Bohnen'),
      spot('Kolo', 'kolo'),
      conclusion,
    ]);
    const head = html.slice(0, html.indexOf('</header>'));
    // Die Zeile zählt Spots auf und heißt nicht „Kapitel".
    expect(head).toContain('aria-label="Die Spots"');
    // Das Fazit ist kein Spot.
    expect(head).not.toContain('Fünf Pizzen');
    expect(head).toContain('href="#saucen"');
    expect(head).toMatch(/href="#kolo-coffee-[^"]*"[^>]*>Kolo Coffee<\/a>/);
  });

  // Die Zeile gibt es nur, wenn Spots gelistet sind: Ein Essay mit
  // Zwischenüberschriften bekommt keine.
  it('shows no chapter row for an essay that lists no spots', () => {
    const html = render([
      h2('Von der Sterneküche'),
      para('x'),
      h2('Das Croissant'),
      spot('Crapulix', 'crapulix'),
    ]);
    expect(html).not.toContain('aria-label="Die Spots"');
  });

  // Ein erzählender Guide gliedert nach Themen, die Spots stehen im Text: Seine
  // Überschriften gehören nicht in die Zeile.
  it('lists only headings that open a spot', () => {
    const narrative = render([
      h2('Als Berlin chinesisch essen lernte'),
      para('x'),
      spot('Ottenthal', 'ottenthal'),
      h2('Die neue Kantstraße'),
      para('y'),
      spot('Kuchi', 'kuchi'),
    ]);
    expect(narrative).not.toContain('aria-label="Die Spots"');

    const mixed = render([
      h2('Saucen'),
      para('x'),
      h2('Kolo Coffee – Mikrorösterei'),
      spot('Kolo', 'kolo'),
      h2('Spumante'),
      spot('Spumante', 'spumante'),
    ]);
    const head = mixed.slice(0, mixed.indexOf('</header>'));
    expect(head).toContain('aria-label="Die Spots"');
    expect(head).not.toContain('href="#saucen"');
    expect(head).toContain('href="#spumante"');
  });

  it('omits the reading estimate', () => {
    expect(render([para('Kurz.')])).not.toContain('Min. Lesezeit');
  });

  describe('issue', () => {
    const issues = (slugs: string[]) =>
      slugs.map(
        (slug, i) =>
          ({
            _id: `id-${slug}`,
            slug,
            title: `Story ${slug}`,
            date: `2026-09-${String(20 - i).padStart(2, '0')}`,
            imageUrl: `https://cdn.sanity.io/${slug}.webp`,
          }) as NewsArticle
      );

    const renderWith = (related: NewsArticle[], over: Partial<NewsArticle> = {}) =>
      renderToStaticMarkup(
        <NewsArticleShell
          article={{
            _id: 'news-1',
            slug: 'doener',
            title: 'Döner in Berlin',
            titleDe: 'Döner in Berlin',
            date: '2026-04-24',
            imageUrl: 'https://cdn.sanity.io/doener.webp',
            alt: 'Döner im Brot',
            categoryLabelDe: 'Guides',
            content: [para('Text.')],
            contentDe: [para('Text.')],
            ...over,
          }}
          relatedArticles={related}
          locale="de"
          isActive
        />
      );

    it('shows only the date in the credits, without an issue number', () => {
      const html = renderWith(issues(['pizza', 'doener', 'eis', 'donuts']));
      const credits = html.slice(html.indexOf('</h1>'), html.indexOf('</header>'));
      expect(credits).toContain('24. April 2026');
      expect(credits).not.toContain('Issue 3');
      expect(credits).not.toContain('Min. Lesezeit');
    });

    it('opens like Kaleidoscope: headline and credits, then the photo, then the lede', () => {
      const html = renderWith(issues(['doener']), {
        excerptDe: 'Wo Berlin seinen Döner wirklich isst.',
      });
      const at = (needle: string) => html.indexOf(needle);
      expect(at('</h1>')).toBeLessThan(at('24. April 2026'));
      expect(at('24. April 2026')).toBeLessThan(at('alt="Döner im Brot"'));
      expect(at('alt="Döner im Brot"')).toBeLessThan(at('Wo Berlin seinen Döner'));
      expect(at('Wo Berlin seinen Döner')).toBeLessThan(at('</header>'));
    });

    // Nur ein Auftakt: mit Vorspann beginnt der Text normal.
    it('marks the text as led when the head carries a lede', () => {
      const led = renderWith(issues(['doener']), { excerptDe: 'Wo Berlin seinen Döner isst.' });
      expect(led).toMatch(/data-article-content=""[^>]*data-lede=""/);
      expect(renderWith(issues(['doener']))).not.toContain('data-lede');
    });

    it('omits the rubric above the headline', () => {
      const html = renderWith(issues(['doener']));
      expect(html.slice(0, html.indexOf('</header>'))).not.toContain('Guides');
    });

    // Am Telefon schrumpft die Schlagzeile, bis ihr längstes Wort passt.
    it('tells the headline its longest word, a hyphen counting as a break', () => {
      const long = renderWith(issues(['doener']), {
        titleDe: 'Berlin zwischen Smashburger und Mitternachtshunger',
      });
      expect(long).toMatch(/<h1[^>]*style="--title-longest:18"/);
      const compound = renderWith(issues(['doener']), { titleDe: 'Bistro-Abende in Berlin' });
      expect(compound).toMatch(/<h1[^>]*style="--title-longest:7"/);
    });

    it('does not show its own cover again — the tap opened the magazine', () => {
      const html = renderWith(issues(['pizza', 'doener', 'eis']));
      const header = html.slice(0, html.indexOf('</header>'));
      expect(header).not.toContain('data-magazine-cover');
      expect(header).toContain('alt="Döner im Brot"');
      expect(html.match(/<h1/g)).toHaveLength(1);
    });

    it('carries no number for a draft that is not in the run yet', () => {
      const html = renderWith(issues(['pizza', 'eis']));
      expect(html.slice(0, html.indexOf('</header>'))).not.toContain('Issue');
    });

    it('marks the page for the magazine opener to land on', () => {
      expect(renderWith(issues(['doener']))).toContain('data-article-slug="doener"');
    });

    it('shows the next issues as covers with their own numbers', () => {
      const html = renderWith(issues(['pizza', 'doener', 'eis', 'donuts']));
      expect(html).toContain('>Weitere Ausgaben</h2>');
      expect(html).not.toContain('Weiter auf dem Teller');
      const related = html.slice(html.indexOf('Weitere Ausgaben'));
      expect(related).toContain('href="/news"');
      expect(related).toContain('Zum Magazin');
      expect(related).toContain('href="/news/pizza"');
      expect(related).toContain('data-cover-issue="4"');
      expect(related).toContain('href="/news/donuts"');
      expect(related).toContain('data-cover-issue="1"');
      expect(related).not.toContain('href="/news/doener"');
    });

    const articleCard = (articleSlug: string): PortableTextBlock =>
      ({ _type: 'articleCard', _key: `ac-${articleSlug}`, articleSlug }) as unknown as PortableTextBlock;

    it('zeigt einen Artikel-Verweis im Text als Heft mit dem aktuellen Titel', () => {
      const content = [para('Text.'), articleCard('pizza'), para('Weiter.')];
      const html = renderWith(issues(['pizza', 'doener']), { content, contentDe: content });
      const body = html.slice(0, html.indexOf('Weitere Ausgaben'));
      expect(body).toContain('href="/news/pizza"');
      expect(body).toContain('data-cover-issue="2"');
      expect(body).toContain('Story pizza');
    });

    it('lässt einen Verweis auf einen unveröffentlichten oder den eigenen Artikel weg', () => {
      const content = [para('Text.'), articleCard('gibts-nicht'), articleCard('doener')];
      const html = renderWith(issues(['pizza', 'doener']), { content, contentDe: content });
      const body = html.slice(0, html.indexOf('Weitere Ausgaben'));
      expect(body).not.toContain('href="/news/gibts-nicht"');
      expect(body).not.toContain('href="/news/doener"');
    });

    it('stellt einen Verweis hinter das Fazit statt hinein', () => {
      const conclusion = {
        _type: 'block',
        _key: 'fazit',
        style: 'conclusion',
        children: [{ _type: 'span', text: 'Fazit' }],
      } as unknown as PortableTextBlock;
      const content = [conclusion, para('Schluss.'), articleCard('pizza')];
      const html = renderWith(issues(['pizza', 'doener']), { content, contentDe: content });
      const aside = html.slice(html.indexOf('data-block="conclusion"'), html.indexOf('</aside>'));
      expect(aside).toContain('Schluss.');
      expect(aside).not.toContain('href="/news/pizza"');
      const body = document.createElement('div');
      body.innerHTML = html;
      expect(body.querySelectorAll('a[href="/news/pizza"]')).toHaveLength(1);
      expect(body.querySelector('[aria-labelledby="more-issues"] li a')?.getAttribute('href')).toBe('/news/pizza');
    });
  });
});

describe('photo credits', () => {
  it('shows the lead image credit as a link under the photo', () => {
    const html = render([para('Text.')], {
      imageUrl: 'https://cdn.sanity.io/lead.jpg',
      credit: 'Foto: Bostich',
      creditUrl: 'https://maps.google.com/maps/contrib/1',
    });
    const container = document.createElement('div');
    container.innerHTML = html;
    const link = container.querySelector('a[href="https://maps.google.com/maps/contrib/1"]')!;
    expect(link.textContent).toBe('Foto: Bostich');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('puts an inline credit under the caption and shows it without a caption too', () => {
    const image = (key: string, caption?: string): PortableTextBlock => ({
      _type: 'image', _key: key, imageUrl: `https://cdn.sanity.io/${key}.jpg`,
      imageWidth: 900, imageHeight: 600, alt: key, caption, credit: 'Foto: KINK',
    }) as unknown as PortableTextBlock;
    const html = render([image('mit', 'Tatar.'), para('Zwischen.'), image('ohne')]);
    const container = document.createElement('div');
    container.innerHTML = html;
    const captions = [...container.querySelectorAll('figcaption')].map((c) => c.textContent);
    expect(captions).toEqual(['Tatar.Foto: KINK', 'Foto: KINK']);
    expect(container.querySelector('figcaption a')).toBeNull();
  });

  it('shows no credit under our own photos', () => {
    const image = (key: string, caption?: string): PortableTextBlock => ({
      _type: 'image', _key: key, imageUrl: `https://cdn.sanity.io/${key}.jpg`,
      imageWidth: 900, imageHeight: 600, alt: key, caption, credit: 'Foto: Eat This',
      creditUrl: 'https://www.eatthisdot.com/',
    }) as unknown as PortableTextBlock;
    const html = render([image('mit', 'Tatar.'), para('Zwischen.'), image('ohne')]);
    const container = document.createElement('div');
    container.innerHTML = html;
    const captions = [...container.querySelectorAll('figcaption')].map((c) => c.textContent);
    expect(captions).toEqual(['Tatar.']);
    expect(html).not.toContain('Eat This');
  });
});

describe('editorial image spreads', () => {
  const photo = (key: string, width: number, height: number): PortableTextBlock => ({
    _type: 'image', _key: key, imageUrl: `https://cdn.sanity.io/${key}.jpg`,
    imageWidth: width, imageHeight: height, alt: `Photo ${key}`, caption: `Credit ${key}`,
  }) as unknown as PortableTextBlock;

  it('groups consecutive photos with their own ratios and keeps text between separate spreads', () => {
    const html = render([photo('portrait', 600, 900), photo('wide', 1800, 900), para('Between photos.'), photo('single', 900, 900)]);
    const container = document.createElement('div');
    container.innerHTML = html;
    const row = container.querySelector('[data-article-image-row]')!;
    expect(row.querySelectorAll('figure')).toHaveLength(2);
    expect(row.querySelectorAll('figcaption')).toHaveLength(2);
    expect(row.textContent).toContain('Credit portrait');
    expect(row.textContent).toContain('Credit wide');
    expect(row.querySelector('figure')!.getAttribute('style')).toContain('--img-ratio:0.666');
    expect(container.querySelectorAll('[data-article-image-row]')).toHaveLength(1);
    expect(container.querySelectorAll('figure')).toHaveLength(3);
    expect(html.indexOf('Credit wide')).toBeLessThan(html.indexOf('Between photos.'));
    expect(html.indexOf('Between photos.')).toBeLessThan(html.indexOf('Credit single'));
  });

  it('uses pairs for four photos and omits unfilled Sanity image blocks', () => {
    const html = render([photo('a', 600, 900), { _type: 'image', _key: 'empty' } as PortableTextBlock,
      photo('b', 900, 600), photo('c', 900, 900), photo('d', 900, 600)]);
    const container = document.createElement('div'); container.innerHTML = html;
    const rows = [...container.querySelectorAll('[data-article-image-row]')];
    expect(rows.map((row) => row.querySelectorAll('figure').length)).toEqual([2, 2]);
    expect(container.querySelectorAll('img[alt^="Photo"]')).toHaveLength(4);
  });
});

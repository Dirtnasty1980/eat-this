// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapMustEat } from '@/lib/types';

vi.mock('next-intl', () => ({
  useLocale: () => 'de',
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    values ? `${key}:${Object.values(values).join(',')}` : key,
}));
/* Der Zoom selbst ist hier nicht der Gegenstand — nur, WAS das Album ihm als
   Ausgang mitgibt. Der Mock rendert darum genau diesen Slot. */
vi.mock('@/app/components/map/LazyMustEatImageLightbox', () => ({
  default: ({ active, action }: { active: boolean; action?: React.ReactNode }) =>
    active ? <div data-testid="zoom">{action}</div> : null,
}));
vi.mock('@/app/components/MapIntentLink', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

import ProfileAlbum from './ProfileAlbum';

const base = { name: 'Mika Test', countReady: true };
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
function openAlbum() {
  click('albumOpen');
  return within(screen.getByRole('region'));
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ProfileAlbum', () => {
  it('keeps numbered slots in one sequence regardless of whether their images are available', () => {
    const restaurant = { _id: 'r1', name: 'Spot', slug: 'spot', lat: 0, lng: 0 };
    render(
      <ProfileAlbum
        {...base}
        mustEats={[
          { _id: 'third', order: 3, dish: 'Third', image: '/api/must-eat-image/third', restaurant },
          { _id: 'first', order: 1, restaurant },
          {
            _id: 'second',
            order: 2,
            dish: 'Second',
            image: '/api/must-eat-image/second',
            restaurant,
          },
        ]}
        faceUpIds={new Set(['second', 'third'])}
      />
    );
    expect(
      openAlbum()
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['albumCoveredCard', 'Second', 'Third']);
  });

  it('shows only the red back without a number or a spot name', () => {
    const covered: MapMustEat = {
      _id: 'c1',
      order: 31,
      restaurant: { _id: 'r1', name: 'Bar Basta', slug: 'bar-basta', lat: 52.5, lng: 13.4 },
    };
    render(
      <ProfileAlbum {...base} mustEats={[covered]} faceUpIds={new Set()} groupOf={() => 'Mitte'} />
    );

    const page = openAlbum();
    expect(page.queryByText('Bar Basta')).toBeNull();
    expect(page.getByRole('heading').textContent).toBe('Mitte');
    const back = page.getByRole('button', { name: 'albumCoveredCard' });
    expect(back.textContent).toBe('');
    expect(back.querySelector('img')?.getAttribute('src')).toContain('/pics/card-back-360.webp');
  });

  const spot = (id: string, name: string, order: number, restaurantId: string): MapMustEat => ({
    _id: id,
    order,
    restaurant: { _id: restaurantId, name, slug: name.toLowerCase(), lat: 52.5, lng: 13.4 },
  });

  it('pairs desktop pages, jumps to a district on the right and keeps the final odd page', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const cards = Array.from({ length: 15 }, (_, i) => spot('id' + i, 'Stop ' + i, i + 1, 'r' + i));
    const districts = [...Array(12).fill('Mitte'), 'Schöneberg', 'Kreuzberg', 'Neukölln'];
    render(
      <ProfileAlbum
        {...base}
        mustEats={cards}
        faceUpIds={new Set()}
        groupOf={(m) => districts[Number(m.order) - 1]}
      />
    );
    click('albumOpen');
    expect(screen.getAllByRole('region')).toHaveLength(2);
    expect(screen.getAllByRole('heading', { name: 'Mitte' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'albumCoveredCard' })).toHaveLength(12);
    click('Kreuzberg');
    expect(screen.getByRole('region', { name: 'Schöneberg' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Kreuzberg' })).toBeTruthy();
    click('albumNext');
    expect(screen.getByRole('region', { name: 'Neukölln' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'albumNext' })).toBeNull();
    click('albumPrevious');
    expect(screen.getByRole('button', { name: 'albumSpread:2', pressed: true })).toBeTruthy();
    click('albumSpread:1');
    click('albumPrevious');
    expect(screen.getByRole('button', { name: 'albumOpen' })).toBeTruthy();
  });

  it('previews a turn during a drag and keeps the selected page on cancellation', () => {
    const cards = Array.from({ length: 7 }, (_, i) => spot('id' + i, 'Stop ' + i, i + 1, 'r' + i));
    const { container } = render(<ProfileAlbum {...base} mustEats={cards} faceUpIds={new Set()} />);
    const cover = screen.getByRole('button', { name: 'albumOpen' });
    const pointer = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX, clientY: 100 });
      Object.assign(event, { isPrimary: true, pointerId: 1 });
      fireEvent(cover, event);
    };
    pointer('pointerdown', 280);
    pointer('pointermove', 120);
    expect(container.querySelector('[data-turn="forward"]')).toBeTruthy();
    expect(cover.closest('[inert]')).toBeNull();
    pointer('pointercancel', 120);
    expect(container.querySelector('[data-turn]')).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();

    pointer('pointerdown', 280);
    pointer('pointermove', 120);
    pointer('pointerup', 120);
    fireEvent.animationEnd(container.querySelector('[data-turn="forward"]')!);
    expect(screen.queryByRole('button', { name: 'albumOpen' })).toBeNull();
    click('albumPage:2');
    fireEvent.animationEnd(container.querySelector('[data-turn="forward"]')!);
    expect(screen.getAllByRole('button', { name: 'albumCoveredCard' })).toHaveLength(1);
    expect(container.querySelectorAll('section[aria-label]')).toHaveLength(1);
    expect(container.querySelectorAll('img[src*="card-back"]')).toHaveLength(1);
  });

  it('shows each district title and skips page dots for single-page districts', () => {
    render(
      <ProfileAlbum
        {...base}
        mustEats={[
          spot('a', 'Alpha', 1, 'r1'),
          spot('b', 'Beta', 2, 'r2'),
          spot('c', 'Gamma', 3, 'r3'),
        ]}
        faceUpIds={new Set()}
        groupOf={(m) => (m._id === 'b' ? 'Kreuzberg' : 'Mitte')}
      />
    );

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Mikas tab_deck');
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText(/collectionProgress/)).toBeNull();
    expect(openAlbum().getByRole('heading').textContent).toBe('Mitte');
    expect(screen.queryByRole('button', { name: /albumPage:/ })).toBeNull();
    click('Kreuzberg');
    expect(screen.getByRole('region', { name: 'Kreuzberg' })).toBeTruthy();
    click('albumCover');
    expect(screen.getByRole('button', { name: 'albumOpen' })).toBeTruthy();
  });

  it('opens a collected archive card without sending the viewer to a closed spot', () => {
    const card = {
      ...spot('archive', 'Closed Spot', 18, 'closed'),
      archived: true as const,
      dish: 'Collected card',
      image: '/api/must-eat-image/archive',
    };
    render(<ProfileAlbum {...base} mustEats={[card]} faceUpIds={new Set(['archive'])} />);

    openAlbum();
    fireEvent.click(screen.getByRole('button', { name: card.dish }));

    expect(screen.getByTestId('zoom')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('lists each district once and uses dots to reach its other pages', () => {
    const cards = Array.from({ length: 8 }, (_, i) => spot('id' + i, 'Stop ' + i, i + 1, 'r' + i));
    render(
      <ProfileAlbum
        {...base}
        mustEats={[...cards, spot('last', 'Last', 9, 'last')]}
        faceUpIds={new Set()}
        groupOf={(m) => (m._id === 'last' ? 'Mitte' : 'Schöneberg')}
      />
    );
    const districts = within(screen.getByRole('group', { name: 'albumPages' }));
    expect(districts.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'albumCover',
      'Schöneberg',
      'Mitte',
    ]);
    expect(screen.queryByRole('button', { name: /albumPage:/ })).toBeNull();
    const first = openAlbum();
    expect(first.getAllByRole('button')).toHaveLength(6);
    expect(first.queryByText('01')).toBeNull();
    const dots = within(screen.getByRole('group', { name: 'Schöneberg' }));
    expect(dots.getAllByRole('button').map((b) => b.textContent)).toEqual(['', '']);
    click('albumPage:2');
    expect(dots.getByRole('button', { pressed: true }).getAttribute('aria-label')).toBe(
      'albumPage:2'
    );
    expect(districts.getByRole('button', { pressed: true }).textContent).toBe('Schöneberg');
    const page = within(screen.getByRole('region', { name: 'Schöneberg, albumPage:2' }));
    expect(page.getAllByRole('button')).toHaveLength(2);
    expect(page.queryByText('02')).toBeNull();
    expect(page.queryByText(/collectionProgress/)).toBeNull();
    click('Mitte');
    expect(screen.getByRole('region', { name: 'Mitte' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /albumPage:/ })).toBeNull();
    click('Schöneberg');
    expect(screen.getByRole('region', { name: 'Schöneberg, albumPage:1' })).toBeTruthy();
  });

  it.each([
    ['Alex Meier', 'Alex’'],
    ['', 'albumYour'],
    ['local@example.com', 'albumYour'],
  ])('uses a personal title without displaying email addresses (%s)', (name, title) => {
    const { container } = render(
      <ProfileAlbum
        {...base}
        name={name}
        mustEats={[spot('i', 'Spot', 1, 'r')]}
        faceUpIds={new Set()}
      />
    );
    expect(screen.getByRole('heading').textContent).toBe(title + ' tab_deck');
    expect(container.querySelector('img[src*="/avatar/"]')).toBeNull();
    expect(container.querySelectorAll('[data-album-fan] img[src*="card-back"]')).toHaveLength(3);
    expect(screen.getByText('albumImprint')).toBeTruthy();
  });

  it('renders the three selected starter cards in cover order', () => {
    const faces = ['c', 'a', 'b'].map(id => '/api/must-eat-image/' + id);
    const { container } = render(
      <ProfileAlbum {...base} coverFaces={faces} mustEats={[spot('i', 'Spot', 1, 'r')]} faceUpIds={new Set()} />
    );
    const cover = container.querySelectorAll('[data-album-fan] img');
    expect(Array.from(cover, img => new URL((img as HTMLImageElement).src).pathname)).toEqual(faces);
  });

  it('only lists open cards in the collection and preserves the page on return', () => {
    const cards = [
      spot('i', 'Hidden', 1, 'r1'),
      { ...spot('j', 'Open', 2, 'r2'), dish: 'Ramen', image: '/api/must-eat-image/j' },
    ];
    const props = { ...base, mustEats: cards, faceUpIds: new Set(['j']) };
    const { rerender } = render(<ProfileAlbum {...props} countReady={false} />);
    openAlbum();
    expect(screen.queryByText(/collectionProgress/)).toBeNull();
    rerender(<ProfileAlbum {...props} />);
    expect(screen.queryByText(/collectionProgress/)).toBeNull();
    click('albumCollection');
    expect(screen.getByText('collectionProgress:1,2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'albumCoveredCard' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ramen' })).toBeTruthy();
    click('albumView');
    expect(screen.getByRole('button', { name: 'albumCoveredCard' })).toBeTruthy();
  });

  it('shows no spot labels on an open card', () => {
    const open: MapMustEat = {
      _id: 'o1',
      order: 5,
      dish: 'Ramen',
      image: '/api/must-eat-image/o1',
      restaurant: { _id: 'r1', name: 'Bar Basta', slug: 'bar-basta', lat: 52.5, lng: 13.4 },
    };
    render(<ProfileAlbum {...base} mustEats={[open]} faceUpIds={new Set(['o1'])} />);

    openAlbum();
    expect(screen.queryByText('Bar Basta')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ramen' })).toBeTruthy();
  });

  it('loads protected Must-Eat images directly so the browser sends its capability cookie', () => {
    const mustEats: MapMustEat[] = [
      {
        _id: 'm1',
        dish: 'Ramen',
        image: '/api/must-eat-image/m1',
        restaurant: {
          _id: 'r1',
          name: 'Restaurant',
          slug: 'restaurant',
          lat: 52.5,
          lng: 13.4,
        },
      },
    ];

    const { container } = render(
      <ProfileAlbum {...base} mustEats={mustEats} faceUpIds={new Set(['m1'])} />
    );

    openAlbum();
    // Ein Daumennagel aus der Routen-Leiter, nicht das Original: das Raster
    // zöge sonst Megabytes.
    const image = container.querySelector<HTMLImageElement>(
      'button img[src="/api/must-eat-image/m1?w=360&auto=format&q=80"]'
    );
    expect(image).not.toBeNull();
    expect(image?.getAttribute('loading')).toBe('lazy');
    expect(image?.getAttribute('srcset')).toContain('/api/must-eat-image/m1?w=720');
  });

  /* Safari wählt die srcset-Variante bei jeder Attributänderung neu. Verwendete
     React beim Aufdecken das <img> der Rückseite weiter und setzte nacheinander
     `src`, `srcset`, `sizes`, holte WebKit die 360er und (srcset ohne sizes =
     100vw) die 720er, ein iPhone lüde so jede Karte doppelt. Ein neues Element
     setzt React in der richtigen Reihenfolge (sizes, srcset, src). */
  it('baut beim Aufdecken ein neues <img>, statt das der Rueckseite umzuschreiben', () => {
    // Verdeckt kommt die Karte ohne Bild (die Nutzlast streift es ab), offen mit.
    const card = (image?: string): MapMustEat[] => [
      {
        _id: 'm1',
        dish: 'Ramen',
        ...(image ? { image } : {}),
        restaurant: { _id: 'r1', name: 'Restaurant', slug: 'restaurant', lat: 52.5, lng: 13.4 },
      },
    ];
    const props = {
      faceUpIds: new Set<string>(),
    };
    const slotImage = () =>
      [...container.querySelectorAll<HTMLImageElement>('button img')].find((img) =>
        /card-back|must-eat-image/.test(img.getAttribute('src') ?? '')
      );

    const { container, rerender } = render(<ProfileAlbum {...base} {...props} mustEats={card()} />);
    openAlbum();
    const back = slotImage();
    expect(back?.getAttribute('src')).toContain('card-back');
    rerender(<ProfileAlbum {...base} {...props} mustEats={card('/api/must-eat-image/m1')} />);
    const open = slotImage();

    expect(open?.getAttribute('src')).toContain('/api/must-eat-image/m1');
    expect(open).not.toBe(back);
    const order = [...open!.attributes].map((a) => a.name);
    expect(order.indexOf('sizes')).toBeLessThan(order.indexOf('srcset'));
    expect(order.indexOf('srcset')).toBeLessThan(order.indexOf('src'));
  });

  it('zeigt auf einer verdeckten Karte nur den Rücken, nie Gericht oder Bild', () => {
    const covered: MapMustEat = {
      _id: 'm2',
      order: 26,
      restaurant: { _id: 'r2', name: 'Cafe Kranzler', slug: 'kranzler', lat: 0, lng: 0 },
    };

    const { container } = render(
      <ProfileAlbum {...base} mustEats={[covered]} faceUpIds={new Set()} />
    );

    openAlbum();
    const slot = screen.getByLabelText('albumCoveredCard');
    expect(slot.querySelector('img')?.getAttribute('src')).toContain('/pics/card-back-360.webp');
    expect(container.querySelector('img[src^="/api/must-eat-image"]')).toBeNull();
  });

  it('öffnet aus einer verdeckten Karte das zugehörige Must-Eat-Detail', () => {
    const covered: MapMustEat = {
      _id: 'm3',
      order: 4,
      restaurant: { _id: 'r3', name: 'Atelier Dough', slug: 'atelier-dough', lat: 0, lng: 0 },
    };
    const open: MapMustEat = {
      _id: 'm4',
      dish: 'Donut',
      order: 17,
      image: '/api/must-eat-image/m4',
      restaurant: { _id: 'r4', name: 'Bubar', slug: 'bubar', lat: 0, lng: 0 },
    };

    render(<ProfileAlbum {...base} mustEats={[covered, open]} faceUpIds={new Set(['m4'])} />);

    openAlbum();
    fireEvent.click(screen.getByLabelText('albumCoveredCard'));
    expect(screen.getByTestId('zoom').textContent).not.toContain('Atelier Dough');
    expect(screen.getByRole('link', { name: 'albumOpenMap' }).getAttribute('href')).toBe(
      '/map?me=m3'
    );
  });

  it('öffnet auch aus einer offenen Karte das zugehörige Must-Eat-Detail', () => {
    const open: MapMustEat = {
      _id: 'm4',
      dish: 'Donut',
      order: 17,
      image: '/api/must-eat-image/m4',
      restaurant: { _id: 'r4', name: 'Bubar', slug: 'bubar', lat: 0, lng: 0 },
    };

    render(<ProfileAlbum {...base} mustEats={[open]} faceUpIds={new Set(['m4'])} />);

    openAlbum();
    fireEvent.click(screen.getByLabelText('Donut'));
    expect(screen.getByRole('link', { name: 'albumOpenSpot' }).getAttribute('href')).toBe(
      '/map?me=m4'
    );
  });
});

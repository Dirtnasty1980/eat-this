// @vitest-environment jsdom
import type { AnchorHTMLAttributes } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import HubHeroCopy from './HubHeroCopy';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ prefetch: _prefetch, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }) => <a {...props} />,
}));

vi.mock('./MapIntentLink', () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

afterEach(cleanup);

const cards = ['A', 'B', 'C'].map(dish => ({
  dish, id: 'id-' + dish, mapHref: '/map?r=spot-' + dish, spot: 'Spot ' + dish, description: 'Tip ' + dish,
  image: '/api/must-eat-image/' + dish,
}));

it.each(['de', 'en'] as const)('shows the open fan and direct link before hydration (%s)', locale => {
  const html = renderToStaticMarkup(<HubHeroCopy locale={locale} cards={cards} />);
  expect(html.match(/<h1/g)).toHaveLength(1);
  expect(html).toContain('We tell you what to eat');
  expect(html).toContain(locale === 'de' ? 'Mit Remy chatten' : 'Chat with Remy');
  expect(html).toContain('data-peek="cards"');
  expect(html.match(/data-hero-card=/g)).toHaveLength(3);
  expect(html.match(/data-grip=/g)).toHaveLength(2);
  expect(html).toContain('Tip B');
  expect(html).toContain('href="/map?r=spot-B"');
  expect(html).toContain(locale === 'de' ? 'Auf der Map ansehen' : 'View on the map');
});

it('keeps dish, spot, tip and map destination together for card selections', () => {
  render(<HubHeroCopy locale="de" cards={cards} />);
  const current = screen.getByRole('link', { name: 'B · Spot B' });
  expect(current.getAttribute('href')).toBe('/map?r=spot-B');
  expect(screen.getByRole('button', { name: 'C · Spot C – auswählen' })).toBeTruthy();
  fireEvent.keyDown(current, { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'A · Spot A' }));
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('A');
  expect(screen.getByRole('heading', { level: 2 }).parentElement?.textContent).toBe('ASpot ATip A');
  expect(screen.getByRole('link', { name: 'Auf der Map ansehen' }).getAttribute('href')).toBe('/map?r=spot-A');
});

it('centres the neighbour on the first tap and makes it the restaurant link', () => {
  render(<HubHeroCopy locale="de" cards={cards} />);
  const right = screen.getByRole('button', { name: 'C · Spot C – auswählen' });
  fireEvent.click(right, { detail: 1 });
  expect(screen.getByRole('link', { name: 'C · Spot C' }).getAttribute('href')).toBe('/map?r=spot-C');
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('C');
  expect(screen.getByRole('link', { name: 'Auf der Map ansehen' }).getAttribute('href')).toBe('/map?r=spot-C');
  fireEvent.click(screen.getByRole('button', { name: 'B · Spot B – auswählen' }));
  expect(screen.getByRole('link', { name: 'B · Spot B' }).getAttribute('href')).toBe('/map?r=spot-B');
});

it('links directly to the sole available card', () => {
  const { container } = render(<HubHeroCopy locale="de" cards={cards.slice(0, 1)} />);
  expect(container.querySelector('[data-grip]')).toBeNull();
  expect(screen.getByRole('link', { name: 'Auf der Map ansehen' }).getAttribute('href')).toBe('/map?r=spot-A');
});

it('counts quick swipes separately before the next animation frame', () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('no-preference') }));
  // No animation frame between gestures: only the finger has moved the fan.
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  try {
    const ten = Array.from({ length: 10 }, (_, index) => ({
      ...cards[0], id: String(index), dish: String(index), mapHref: '/map?r=spot-' + index,
    }));
    render(<HubHeroCopy locale="de" cards={ten} />);
    const deck = screen.getByRole('group', { name: 'Must Eats' });
    deck.setPointerCapture = vi.fn();
    Object.defineProperty(deck, 'clientWidth', { value: 375 });
    const swipe = () => {
      for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
        const event = new MouseEvent(type, {
          bubbles: true, clientX: type === 'pointerdown' ? 180 : 143, clientY: 100,
        });
        fireEvent(deck, Object.assign(event, { pointerId: 1, isPrimary: true }));
      }
    };
    for (const dish of ['2', '3', '4']) {
      swipe();
      expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(dish);
    }
    expect(screen.getByRole('link', { name: 'Auf der Map ansehen' }).getAttribute('href')).toBe('/map?r=spot-4');
  } finally {
    vi.unstubAllGlobals();
  }
});

// @vitest-environment jsdom
import type { AnchorHTMLAttributes } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import HubHeroCopy from './HubHeroCopy';

vi.mock('./MapIntentLink', () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

afterEach(cleanup);

const cards = ['A', 'B', 'C'].map(dish => ({
  dish, id: 'id-' + dish, spot: 'Spot ' + dish, description: 'Tip ' + dish,
  image: '/api/must-eat-image/' + dish,
}));

it.each(['de', 'en'] as const)('shows the open fan and direct link before hydration (%s)', locale => {
  const html = renderToStaticMarkup(<HubHeroCopy locale={locale} cards={cards} />);
  expect(html.match(/<h1/g)).toHaveLength(1);
  expect(html).toContain('We tell you what to eat');
  expect(html).toContain(locale === 'de' ? 'Mit Remy chatten' : 'Chat with Remy');
  expect(html).toContain('data-peek="cards"');
  expect(html.match(/data-hero-card=/g)).toHaveLength(3);
  expect(html).toContain('Tip B');
  expect(html).toContain('href="/map?me=id-B"');
  expect(html).toContain(locale === 'de' ? 'Auf der Map ansehen' : 'View on the map');
});

it('keeps dish, spot, tip and map destination together for card and slider selections', () => {
  render(<HubHeroCopy locale="de" cards={cards} />);
  const slider = screen.getByRole('slider', { name: 'Must Eat auswählen' });
  fireEvent.click(screen.getByRole('button', { name: 'C · Spot C' }));
  expect(slider.getAttribute('aria-valuetext')).toBe('3 von 3 · C');
  fireEvent.change(slider, { target: { value: '1' } });
  expect(slider.getAttribute('aria-valuetext')).toBe('1 von 3 · A');
  expect(screen.getByRole('button', { name: 'A · Spot A' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('A');
  expect(screen.getByText('Spot A')).toBeTruthy();
  expect(screen.getByText('Tip A')).toBeTruthy();
  expect(screen.getByRole('link').getAttribute('href')).toBe('/map?me=id-A');
});

it('keeps the first card usable without pagination when only one is available', () => {
  render(<HubHeroCopy locale="de" cards={cards.slice(0, 1)} />);
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.getByRole('link').getAttribute('href')).toBe('/map?me=id-A');
});

it('counts quick swipes separately and lets a finger take over an unfinished slider jump', () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('no-preference') }));
  // No animation frame between gestures: only the finger has moved the fan.
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  try {
    const ten = Array.from({ length: 10 }, (_, index) => ({
      ...cards[0], id: String(index), dish: String(index),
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
    fireEvent.change(screen.getByRole('slider'), { target: { value: '7' } });
    expect(screen.getByRole('link').getAttribute('href')).toBe('/map?me=6');
    swipe();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/map?me=3');
  } finally {
    vi.unstubAllGlobals();
  }
});

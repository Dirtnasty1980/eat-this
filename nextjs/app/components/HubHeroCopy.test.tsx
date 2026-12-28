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

it('keeps dish, spot, tip and map destination together for card and dot selections', () => {
  render(<HubHeroCopy locale="de" cards={cards} />);
  for (const [label, dish] of [['C · Spot C', 'C'], ['Karte 1 · A', 'A']]) {
    const button = screen.getByRole('button', { name: label });
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(dish);
    expect(screen.getByText('Spot ' + dish)).toBeTruthy();
    expect(screen.getByText('Tip ' + dish)).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/map?me=id-' + dish);
  }
});

it('keeps the first card usable without pagination when only one is available', () => {
  render(<HubHeroCopy locale="de" cards={cards.slice(0, 1)} />);
  expect(screen.queryByRole('button', { name: /^Karte / })).toBeNull();
  expect(screen.getByRole('link').getAttribute('href')).toBe('/map?me=id-A');
});

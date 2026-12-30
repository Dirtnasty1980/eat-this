// @vitest-environment jsdom
import type { AnchorHTMLAttributes } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import HubHeroCopy from './HubHeroCopy';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ prefetch: _prefetch, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }) => <a {...props} />,
}));

vi.mock('./MapIntentLink', () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

afterEach(cleanup);

const cards = [
  'mustead-main-13', 'mustead-main-2', 'mustead-main-14', 'must-eat-oukan-tokoroten',
  '80307ebe-5142-4421-b615-93200a5cfb55',
].map((id, i) => ({
  id, dish: 'Dish ' + i, mapHref: '/map?r=spot-' + i, spot: 'Spot ' + i,
  image: '/api/must-eat-image/' + id,
}));

it.each(['de', 'en'] as const)('shows the map CTA and direct dish links before hydration (%s)', locale => {
  const html = renderToStaticMarkup(<HubHeroCopy locale={locale} cards={cards} />);
  expect(html.match(/<h1/g)).toHaveLength(1);
  expect(html).toContain('We tell you what to eat');
  expect(html).toContain(locale === 'de' ? 'Map öffnen' : 'Explore the map');
  expect(html).toContain('href="/map"');
  expect(html).toContain('href="/must-eats"');
  expect(html).toContain('href="/map?r=november-brasserie"');
  for (const card of cards) {
    expect(html.split('href="' + card.mapHref + '"')).toHaveLength(2);
    expect(html).toContain(card.dish + ' · ' + card.spot);
  }
});

it('keeps the approved positions if a dish drops out of the public catalog', () => {
  render(<HubHeroCopy locale="de" cards={[cards[2], cards[0]]} />);
  expect(screen.queryByRole('link', { name: /Dish 1/ })).toBeNull();
  const dish = screen.getByRole('link', { name: /Dish 2/ });
  expect(dish.getAttribute('data-hero-card')).toBe('sabich');
  expect(dish.getAttribute('href')).toBe(cards[2].mapHref);
  expect(screen.getByRole('link', { name: 'Map öffnen' }).getAttribute('href')).toBe('/map');
});

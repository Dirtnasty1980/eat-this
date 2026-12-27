import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';

const authState = vi.hoisted(() => ({
  user: null as { displayName?: string | null; email?: string | null } | null,
  loading: false,
}));

vi.mock('@/lib/auth', () => ({ useAuth: () => authState }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({
    children,
    href,
    className,
  }: {
    children: ReactNode;
    href: string;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('./MapIntentLink', () => ({
  default: ({
    children,
    href,
    className,
  }: {
    children: ReactNode;
    href: string;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import HubHeroCopy from './HubHeroCopy';

function render(locale: 'de' | 'en' = 'de') {
  return renderToStaticMarkup(<HubHeroCopy locale={locale} />);
}

describe('HubHeroCopy', () => {
  beforeEach(() => { authState.user = null; authState.loading = false; });

  it('renders one accessible headline and the three selected Must Eats', () => {
    const html = render();
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('We tell you what to eat');
    expect(html).toContain('data-hero-mark');
    expect(html).toContain('aria-label="Mit Remy chatten"');
    expect(html).toContain('data-peek="cards"');
    expect(html).toContain('src="/buddy/remy.webp"');
    expect(html.indexOf('data-hero-remy')).toBeLessThan(html.indexOf('data-hero-card'));
    const cards = html.match(/<img [^>]*alt="[^"]+ · [^"]+"[^>]*>/g)!;
    expect(cards).toHaveLength(3);
    expect(cards[0]).toMatch(/fetchpriority="auto"/i);
    expect(cards[0]).toMatch(/loading="eager"/i);
    expect(cards[1]).toMatch(/fetchpriority="high"/i);
    expect(cards[2]).toMatch(/fetchpriority="high"/i);
    expect(html).toContain('Spicy Thai Sausage · Bar Basta');
    expect(html).toContain('Kinmedai Sashimi · November Brasserie');
    expect(html).toContain('Sabich · Kitten Deli');
    expect(html).toContain('href="/must-eats"');
    expect(html).toContain('href="/map"');
    expect(html).toContain('Auf der Map entdecken, vor Ort probieren und als Sammelkarten verewigen.');
    expect(html).toContain('Map öffnen');
    const english = render('en');
    expect(english).toContain('Discover them on the map, try them in person and collect the cards.');
    expect(english).toContain('Explore the map');
    expect(english).toContain('aria-label="Chat with Remy"');
  });

  it('keeps exactly the same hero before and after sign-in, including hydration', () => {
    const guest = render();
    authState.loading = true;
    expect(render()).toBe(guest);
    authState.loading = false;
    authState.user = { displayName: 'Alex Tester', email: 'alex@example.com' };
    expect(render()).toBe(guest);
    expect(guest).not.toContain('data-auth-only');
    expect(guest).not.toContain('data-guest-only');
    expect(guest).not.toContain('href="/profile"');
  });
});

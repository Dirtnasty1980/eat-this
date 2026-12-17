import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PackCheckout from '@/app/components/PackCheckout';
import { CATALOG } from '@/lib/stripe-catalog';
import PackBuyButton from './PackBuyButton';

const auth = vi.hoisted(() => ({ user: null as { uid: string } | null }));
vi.mock('@/lib/auth', () => ({ useAuth: () => auth }));
const ownership = vi.hoisted(() => ({ additional: 16, owned: new Set<string>() as Set<string> | null }));
vi.mock('@/app/components/PackOwnership', () => ({ usePackOwnership: () => ({
  owned: ownership.owned, coverage: { 'category-breakfast': { total: 18, additional: ownership.additional } }, failed: false,
}) }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}));
afterEach(() => {
  auth.user = null;
  ownership.owned = new Set();
  ownership.additional = 16;
});

vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));

const props = {
  packId: 'category-breakfast',
  packName: 'Breakfast',
  amountCents: 299,
  locale: 'de' as const,
  label: 'Kaufen',
  pendingLabel: 'Lädt',
  ownedLabel: 'Öffnen',
  ownedHref: '/profile',
  errorLabel: 'Fehler',
  price: null,
  paymentMarks: null,
};

describe('PackCheckout payment details', () => {
  const checkout = () => renderToStaticMarkup(<PackCheckout pack={CATALOG['category-breakfast']} locale="de" />);

  it('shows price and payment methods for a pack with new cards', () => {
    const html = checkout();
    expect(html).toContain('€');
    expect(html).toContain('Einmalzahlung, kein Abo');
    expect(html).toContain('Apple Pay');
    expect(html).toContain('Pack kaufen');
  });

  it.each(['category-breakfast', 'all-berlin', 'collected'])('omits the purchase details for %s', (access) => {
    auth.user = { uid: 'member' };
    if (access === 'collected') ownership.additional = 0;
    else ownership.owned = new Set([access]);
    const html = checkout();
    expect(html).toContain('Alle aktuellen Karten');
    expect(html).toContain('href="/map"');
    expect(html).not.toContain('€');
    expect(html).not.toContain('Einmalzahlung');
    expect(html).not.toContain('Apple Pay');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('<button');
  });
});

describe('PackBuyButton styling contract', () => {
  // Der Kauf ist immer der große Hausknopf (et-btn, globals.css); eine
  // einbettende Fläche gibt nur ihre Layout-Klasse dazu.
  it('is always the large house button; an embedding surface only adds layout', () => {
    expect(renderToStaticMarkup(<PackBuyButton {...props} />)).toContain('class="et-btn et-btn-lg"');
    const html = renderToStaticMarkup(<PackBuyButton {...props} className="overview-buy" />);
    expect(html).toContain('class="et-btn et-btn-lg overview-buy"');
  });
});

describe('PackBuyButton ownership', () => {
  it('only shows the purchase button to guests and personal counts to account holders', () => {
    const guest = renderToStaticMarkup(<PackBuyButton {...props} />);
    expect(guest.match(/<button/g)).toHaveLength(1);
    expect(guest).not.toContain('<p');
    expect(guest).toContain('>Kaufen</button>');
    auth.user = { uid: 'member' };
    expect(renderToStaticMarkup(<PackBuyButton {...props} />)).toContain('18 Karten · 16 neu für dich');
    expect(renderToStaticMarkup(<PackBuyButton {...props} locale="en" />)).toContain('18 cards · 16 new for you');
  });
  it.each(['category-breakfast', 'all-berlin'])('opens the map immediately for %s owners', (id) => {
    ownership.owned = new Set([id]);
    const html = renderToStaticMarkup(<PackBuyButton {...props} />);
    expect(html).toContain('href="/profile"');
    expect(html).not.toContain('<button');
  });
  it('does not treat another category as owned', () => {
    ownership.owned = new Set(['category-pizza']);
    const html = renderToStaticMarkup(<PackBuyButton {...props} />);
    expect(html).toContain('Kaufen');
    expect(html).not.toContain('disabled');
  });
  it('keeps the purchase label visible while ownership is checked', () => {
    ownership.owned = null;
    const html = renderToStaticMarkup(<PackBuyButton {...props} />);
    expect(html).toContain('disabled');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('>Kaufen</button>');
  });
});

it('offers the map without checkout if all cards are already revealed', () => {
  ownership.additional = 0;
  const html = renderToStaticMarkup(<PackBuyButton {...props} />);
  expect(html).toContain('Alle aktuellen Karten');
  expect(html).toContain('href="/profile"');
  expect(html).not.toContain('>Kaufen<');
});

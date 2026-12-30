import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import HubFaq from '@/app/components/HubFaq';

vi.mock('@/lib/sanity.server', () => ({
  getPackContents: async () => ({ allBerlin: { mustEats: 137 } }),
}));

describe('HubFaq', () => {
  it('renders the FAQ heading and closed questions with the current catalog size', async () => {
    const html = renderToStaticMarkup(await HubFaq({ locale: 'de' }));
    expect(html).toContain('Noch Fragen?');
    expect(html.match(/<details\b/g)).toHaveLength(10);
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(html).toContain('<summary');
    expect(html).toContain('Wie decke ich eine Karte auf?');
    expect(html).toContain('50 Meter');
    expect(html).toContain('Was kostet Eat This?');
    expect(html).toContain('Was ist ein Must Eat?');
    expect(html).toContain('Von aktuell 137 Must Eats');
    expect(html.match(/bekommst du einmalig 20 weitere/g)).toHaveLength(1);
  });

  it.each([
    ['de', 'Frau mit Gabel'],
    ['en', 'Woman with a fork'],
  ] as const)('shows the homepage preview photo before the questions (%s)', async (locale, alt) => {
    const html = renderToStaticMarkup(await HubFaq({ locale }));
    const intro = html.split('<details')[0];
    expect(intro).toContain('<img');
    expect(intro).toContain('og-card-square.png');
    expect(intro).toContain(`alt="${alt}`);
  });

  it('uses homeV2 section structure with hv-title heading', async () => {
    const html = renderToStaticMarkup(await HubFaq({ locale: 'de' }));
    expect(html).toContain('homeV2');
    expect(html).toContain('hv-title');
    expect(html).toContain('hv-head');
  });
});

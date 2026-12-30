import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, className }: any) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('next/image', () => ({ default: () => null }));
import MagazineGrid from './MagazineGrid';

const articles = [
  {
    title: 'Beste Pizza 2026',
    slug: 'beste-pizza',
    image: '/a.webp',
    date: '2026-09-25',
    month: 'September 2026',
    issue: 27,
    cover: null,
  },
  { title: 'Neukölln Guide', slug: 'nk-guide', restaurantName: 'Café Test', image: '/b.webp', month: '', issue: 26, cover: null },
];

describe('MagazineGrid', () => {
  it('links articles to the news route', () => {
    const html = renderToStaticMarkup(<MagazineGrid articles={articles} locale="de" />);
    expect(html).toContain('/news/beste-pizza');
    expect(html).toContain('Beste Pizza 2026');
    expect(html).toContain('>Magazin</h2>');
    expect(html).toContain('data-issue-preview');
    expect(html).not.toContain('Nächste Ausgabe');
    expect(html).not.toContain('Alle Artikel');
    expect(html).not.toContain('href="/news" class="hv-link"');
  });
  it('prints the issue number and month on the featured magazine', () => {
    const html = renderToStaticMarkup(<MagazineGrid articles={articles} locale="de" />);
    expect(html).toContain('data-cover-issue="27"');
    expect(html).toContain('data-cover-issue="26"');
    expect(html).toContain('September 2026');
    expect(html).not.toContain('25. September 2026');
  });
  it('keeps the latest issue separate from the archive and localizes the headings', () => {
    const html = renderToStaticMarkup(<MagazineGrid articles={articles} locale="en" />);
    expect(html).toContain('Read article');
    const list = html.split('<ol')[1];
    expect(list).toContain('Earlier issues');
    expect(list).toContain('/news/nk-guide');
    expect(list).toContain('Café Test');
    expect(list).not.toContain('/news/beste-pizza');
    const single = renderToStaticMarkup(<MagazineGrid articles={articles.slice(0, 1)} locale="de" />);
    expect(single).toContain('Artikel lesen');
    expect(single).not.toContain('Frühere Ausgaben');
  });
  it('gives older issues a local publication date and teaser when available', () => {
    const dated = { ...articles[1], date: '2026-12-08', month: 'Dezember 2026', excerpt: 'Ein kurzer Vorgeschmack.' };
    const de = renderToStaticMarkup(<MagazineGrid articles={[articles[0], dated]} locale="de" />);
    expect(de).toContain('8. Dezember 2026');
    expect(de).toContain('Ein kurzer Vorgeschmack.');
    const en = renderToStaticMarkup(<MagazineGrid articles={[articles[0], dated]} locale="en" />);
    expect(en).toContain('December 8, 2026');
    const undated = renderToStaticMarkup(<MagazineGrid articles={articles} locale="de" />);
    expect(undated.split('<ol')[1]).not.toContain('<time');
  });
  it('uses the short name for Frühstück 3000 in the mobile shelf', () => {
    const spot = { ...articles[1], restaurantName: 'Frühstück 3000 Kreuzberg' };
    const html = renderToStaticMarkup(<MagazineGrid articles={[articles[0], spot]} locale="de" />);
    expect(html).toContain('<h4>Frühstück 3000</h4>');
  });
  it('loads the masthead lazily, so it never competes with the hero', () => {
    const html = renderToStaticMarkup(<MagazineGrid articles={articles} locale="de" />);
    expect(html).not.toContain('rel="preload"');
  });
  it('renders nothing when empty', () => {
    expect(renderToStaticMarkup(<MagazineGrid articles={[]} locale="de" />)).toBe('');
  });
});

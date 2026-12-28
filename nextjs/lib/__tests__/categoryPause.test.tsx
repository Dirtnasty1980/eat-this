import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { SITE_URL } from '../constants';
import { evaluate, parse } from 'groq-js';
import { expect, it } from 'vitest';
import { pausedSpotLinks } from '../categories';
import { categoryBySlugQuery } from '../queries';

it('lists only indexable temporary closures of this category separately', async () => {
  const cat = { _type: 'category', _id: 'ice', slug: { current: 'sweets' } };
  const shop = {
    _type: 'restaurant', _id: 'ice-shop', name: 'Eis', slug: { current: 'eis' }, isClosed: true,
    district: 'Mitte', shortDescription: 'Sorbet',
    image: { asset: { _type: 'reference', _ref: 'photo' }, credit: 'Eis', creditUrl: 'https://example.org' },
    categories: [{ _type: 'reference', _ref: cat._id }],
  };
  const dataset = [
    { _id: 'photo', _type: 'sanity.imageAsset', url: 'https://cdn.sanity.io/eis.jpg' },
    cat, shop, { ...shop, categories: [] }, { ...shop, isOpen: false },
    { ...shop, isClosed: false }, { ...shop, seo: { noIndex: true } },
  ];
  const result = await evaluate(parse(categoryBySlugQuery), { dataset, params: { slug: 'sweets' } });
  expect((await result.get()).pausedSpots).toMatchObject([{
    _id: 'ice-shop', name: 'Eis', slug: 'eis', district: 'Mitte', shortDescription: 'Sorbet',
    descriptionEn: null, photo: expect.stringContaining('https://cdn.sanity.io/eis.jpg?'),
  }]);
});

it('links only to canonical destinations in an available language', () => {
  const cat = {
    slug: 'sweets', name: 'Eis', pausedSpots: [
      { name: 'A', slug: 'a', descriptionEn: '   ' },
      { name: 'B', slug: 'b', descriptionEn: 'Seasonal' },
      { name: 'Gone', slug: 'phantom-bar' },
      { name: 'Redirect', slug: 'hokey-pokey' },
    ].map(spot => ({ ...spot, _id: spot.slug })),
  };
  function markup(locale: 'de' | 'en') {
    return renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="Europe/Berlin">
        {pausedSpotLinks(cat, locale).map(spot => (
          <Link key={spot.href} href={spot.href} prefetch={false}>{spot.name}</Link>
        ))}
      </NextIntlClientProvider>
    );
  }
  expect(markup('en').match(/href="[^"]+"/g)).toEqual([
    `href="${SITE_URL}/restaurant/a"`, 'href="/en/restaurant/b"',
  ]);
  expect(markup('de').match(/href="[^"]+"/g)).toEqual([
    'href="/restaurant/a"', 'href="/restaurant/b"',
  ]);
});

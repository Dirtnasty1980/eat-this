import { evaluate, parse } from 'groq-js';
import { describe, expect, it } from 'vitest';
import { articlesAboutRestaurant, guideTeaserBySlugQuery } from '../queries';

const spot = { _type: 'restaurant', _id: 'r' };
const card = { _type: 'spotCard', restaurantRef: { _ref: spot._id } };
const other = { ...card, restaurantRef: { _ref: 'other' } };
const story = (slug: string) => ({
  _type: 'newsArticle', _id: slug, slug: { current: slug },
  title: 'English', titleDe: 'Deutsch', content: [card], contentDe: [card],
});
const dataset = [
  spot,
  { ...story('hidden'), seo: { noIndex: true } },
  { ...story('en-only'), contentDe: [] },
  { ...story('de-only'), content: [other] },
  { ...story('both'), content: [card, other], contentDe: [card, other] },
  { ...story('third'), content: [card, other, other], contentDe: [card, other, other] },
];

describe('localized magazine links', () => {
  it.each([
    ['de', ['de-only', 'both']],
    ['en', ['en-only', 'both']],
    [null, ['de-only', 'en-only']],
  ])('filters by reference before limiting the results for %s', async (articleLocale, expected) => {
    const params = { articleLocale, articleLimit: 2 };
    const query = parse(`*[_id == "r"][0]{ ${articlesAboutRestaurant} }.articles[].slug`, { params });
    const value = await evaluate(query, { dataset, params });
    expect(await value.get()).toEqual(expected);
  });

  it('skips the missing translation on hubs', async () => {
    const query = parse(guideTeaserBySlugQuery);
    const get = async (locale: string) => (await evaluate(query, {
      dataset, params: { locale, slug: 'en-only' },
    })).get();
    expect(await get('de')).toBeNull();
    expect(await get('en')).toMatchObject({ title: 'English', slug: 'en-only' });
  });
});

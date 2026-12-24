import { evaluate, parse } from 'groq-js';
import { expect, it } from 'vitest';
import { articleBySlugQuery } from '../queries';

it('projects only publishable gallery photos in editorial order for both article languages', async () => {
  const block = { _type: 'spotCard', restaurantRef: { _ref: 'restaurant' } };
  const assets = ['private', 'first', 'second'].map(id => ({
    _type: 'sanity.imageAsset', _id: id, url: `https://cdn.sanity.io/${id}.jpg`,
  }));
  const gallery = assets.map(({ _id }) => ({
    asset: { _ref: _id }, alt: _id, credit: 'Foto: Anna',
    ...(_id === 'private' ? {} : { creditUrl: 'https://example.org/photo' }),
  }));
  const dataset = [
    ...assets,
    { _type: 'restaurant', _id: 'restaurant', gallery },
    { _type: 'newsArticle', slug: { current: 'guide' }, content: [block], contentDe: [block] },
  ];
  const result = await evaluate(parse(articleBySlugQuery), { dataset, params: { slug: 'guide' } });
  const article = await result.get();
  for (const [spot] of [article.content, article.contentDe]) {
    expect(spot.restaurantGallery).toEqual(['first', 'second'].map(id => ({
      imageUrl: expect.stringContaining(`/${id}.jpg?`), alt: id, credit: 'Foto: Anna', creditUrl: 'https://example.org/photo',
    })));
  }
});

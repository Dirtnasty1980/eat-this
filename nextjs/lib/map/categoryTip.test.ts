import { expect, it } from 'vitest';
import { categoryTips, listTip } from './categoryTip';

const cafe = {
  name: 'Common', cuisineType: 'Café',
  categories: [{ slug: 'pizza', name: 'Pizza' }, { slug: 'kaffee', name: 'Kaffee', nameEn: 'Coffee' }],
  tip: 'Abends eine Pizza aus dem Fenster im Hof holen.',
  tipEn: 'Grab a pizza from the courtyard window in the evening.',
};
const spot = { ...cafe, categoryTips: categoryTips(cafe) };

it('shows only a relevant public tip in the chosen language', () => {
  expect(listTip(spot, 'de', 'pizza')).toBe(cafe.tip);
  expect(listTip(spot, 'en', 'All', 'Pizza Neukölln')).toBe(cafe.tipEn);
  expect(listTip(spot, 'de', 'All', 'Common')).toBeUndefined();
  expect(listTip(spot, 'de', 'kaffee')).toBeUndefined();
  expect(listTip(spot, 'de', 'All')).toBeUndefined();
  expect(listTip(spot, 'de', 'All', 'Pizzabrot')).toBeUndefined();
});

it('skips redundant, long and missing copy without leaking another language', () => {
  expect(categoryTips({ ...cafe, name: 'Pizza Common' })).toBeNull();
  expect(categoryTips({ ...cafe, cuisineType: 'Pizza' })).toBeNull();
  expect(categoryTips({ ...cafe, tip: cafe.tip.repeat(4), tipEn: undefined })).toBeNull();
  expect(listTip({ ...spot, categoryTips: categoryTips({ ...cafe, tipEn: undefined }) }, 'en', 'pizza')).toBeUndefined();
});

it('requires explicit evidence of evening service beyond a recommendation', () => {
  expect(categoryTips(cafe)?.[0].eveningWindow).toBeUndefined();
  expect(categoryTips({ ...cafe, searchText: 'Café, abends Pizzafenster im Hof.' })?.[0].eveningWindow).toBe(true);
});

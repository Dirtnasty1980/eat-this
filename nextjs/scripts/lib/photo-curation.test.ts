import { it, expect } from 'vitest';
import { ownerPhotos, isOwnerPhoto, googleProfile } from './photo-curation';
it('requires the complete name, including the branch', () => {
  expect(isOwnerPhoto('KINK Bar & Restaurant', 'Kink Bar Restaurant')).toBe(true);
  expect(isOwnerPhoto('LIU 成都味道', 'LIU 成都味道')).toBe(true);
  for (const who of ['ZZ Cafe Mitte', 'ZZ', 'Cafe', 'Lisa ZZ', 'ZZ Cafe West', undefined])
    expect(isOwnerPhoto(who, 'ZZ Cafe Ost')).toBe(false);
  expect(isOwnerPhoto('Maria Berlin', 'Bar Berlin')).toBe(false);
});
it('accepts only a unique profile and the original place resource', () => {
  const author = {
    displayName: 'Test',
    uri: '//maps.google.com/maps/contrib/123456',
  };
  const good = {
    name: 'places/abc/photos/ABC-01',
    authorAttributions: [author],
  };
  const photos = [
    good,
    { ...good, name: 'places/wrong/photos/ABC-01' },
    { ...good, name: 'places/abc/photos/../x' },
    { ...good, authorAttributions: [author, author] },
    ...['', 'https://maps.google.com.evil.com/maps/contrib/123', 'https://instagram.com/test'].map(
      (uri) => ({ ...good, authorAttributions: [{ ...author, uri }] })
    ),
  ];
  expect(ownerPhotos({ id: 'abc', photos }, 'Test')).toEqual([
    {
      name: good.name,
      credit: 'Foto: Test',
      creditUrl: 'https://maps.google.com/maps/contrib/123456',
    },
  ]);
});
it('rejects links that are not Google profile links', () => {
  expect(googleProfile('https://maps.google.com/maps/contrib/123?x')).toBeUndefined();
  expect(googleProfile('//maps.google.com/maps/contrib/123')).toBe(
    'https://maps.google.com/maps/contrib/123'
  );
});

import {sourceAllowed, assignments, pictures} from './photoSources'
import {expect, it} from 'vitest'
import {set, unset} from 'sanity'
import {promotePhoto, editorPatches, ownCredit, canConfirmOwn} from './spotPhotos'

const asset = (_ref: string) => ({_ref, _type: 'reference'})
const image = {_type: 'image', asset: asset('a'), credit: 'Foto: Eat This', alt: 'Schnitzel'}
const facade = {
  _key: 'front',
  _type: 'image',
  asset: asset('b'),
  alt: 'Neonschrift',
  credit: 'Foto: Maria',
  creditUrl: 'https://example.com/',
  crop: {left: 0.1, right: 0, top: 0.2, bottom: 0},
  hotspot: {x: 0.45, y: 0.3, width: 0.2, height: 0.1},
}
const path = ['gallery', {_key: 'front'}]

it('tauscht vollständige Bilddaten am richtigen Galerieplatz in einem Schritt', () => {
  const {_key, ...main} = facade
  expect(promotePhoto({image, gallery: [{...image, _key: 'other'}, facade]}, _key)).toEqual([
    set(main, ['image']),
    set({...image, _key}, path),
  ])
})

it('entfernt nur den gewählten Platz, wenn es noch kein Hauptbild gibt', () => {
  const {_key, ...main} = facade
  expect(promotePhoto({gallery: [facade]}, _key)).toEqual([set(main, ['image']), unset(path)])
})

it('verhindert einen Tausch während des Uploads oder nach Entfernen eines Fotos', () => {
  expect(promotePhoto({gallery: [facade]}, 'missing')).toEqual([])
  expect(promotePhoto({image: {...image, _upload: {}}, gallery: [facade]}, 'front')).toEqual([])
  expect(promotePhoto({gallery: [{...facade, _upload: {}}]}, 'front')).toEqual([])
})

it('lässt nur Ausschnitt, Fokus und Alttext im nativen Editor zu', () => {
  const changes = [set(0.35, ['hotspot', 'x']), set(0.2, ['crop', 'left']), set('Tür', ['alt'])]
  expect(
    editorPatches([
      ...changes,
      set(asset('new'), ['asset']),
      set(facade, []),
      set('Fake', ['credit']),
    ]),
  ).toEqual(changes)
})
it('verwendet nur die eigenen Domains und zulässige Pfade', () => {
  for (const url of [
    'https://eatthisdot.com',
    'https://www.eatthisdot.com/map',
    'https://eatthisdot.com/about/',
  ])
    expect(sourceAllowed({...image, creditUrl: url}, {})).toBe(true)
  expect(sourceAllowed({...image, creditUrl: 'https://eatthisdot.com.evil.example/'}, {})).toBe(
    false,
  )
})
it('schützt Google-Quellen und lässt nur Bestätigung eigener Fotos zu', () => {
  const google = {
    ...facade,
    credit: 'Foto: Restaurant',
    creditUrl: 'https://maps.google.com/maps/contrib/1234',
  }
  const spot = {name: 'Restaurant', googlePlaceId: 'p1', image, gallery: [google]}
  expect(canConfirmOwn(google)).toBe(false)
  expect(assignments(pictures(spot)).map((x) => x.picture.photo)).toEqual([image])
  expect(sourceAllowed({...image, ...ownCredit}, spot)).toBe(true)
  expect(sourceAllowed(facade, spot, spot)).toBe(false)
  expect(sourceAllowed(google, spot)).toBe(false)
  expect(sourceAllowed(google, spot, spot)).toBe(true)
  expect(
    sourceAllowed(google, {...spot, googlePlaceId: undefined}, {...spot, googlePlaceId: undefined}),
  ).toBe(false)
  const guest = {...google, credit: 'Foto: Gast'}
  expect(sourceAllowed(guest, spot, {...spot, gallery: [guest]})).toBe(false)
  expect(sourceAllowed(google, {googlePlaceId: 'other'}, spot)).toBe(false)
  const imported = {...google, googleImport: 'p1/b'}
  expect(sourceAllowed(imported, spot)).toBe(true)
  expect(sourceAllowed({...imported, asset: asset('c')}, spot)).toBe(false)
  expect(sourceAllowed({...imported, ...ownCredit}, spot)).toBe(false)
})

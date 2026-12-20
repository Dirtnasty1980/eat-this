import {expect, it, vi} from 'vitest'
import type {SanityClient} from 'sanity'
import {dashboard, type Entry} from '../structure/queries'
import {assignments, saveSources} from './photoSources'
import {parseUrls} from './mapsLinks'
import {articleIssues, checkRanking} from './editorChecks'
import {parseWeek, serializeWeek} from './openingHours'

const image = {asset: {_ref: 'image-1'}}
const row = {
  _id: 'a',
  _rev: 'r',
  _type: 'restaurant',
  name: 'A',
  title: 'A',
  _updatedAt: 'today',
  image,
} as Entry
const draft = {...row, _id: 'drafts.a', gallery: [{_key: 'test', asset: {_ref: 'image-2'}}]}
it('zählt Entwürfe einmal, trennt fehlende Quellen von fehlenden Fotos und lässt dauerhaft geschlossene Spots aus', () => {
  const data = dashboard([
    row,
    draft,
    {...row, _id: 'b', image: undefined},
    {...row, _id: 'c', isOpen: false},
  ])
  expect([data.spots, data.photoSource, data.missing.length, data.noPhoto, data.closed]).toEqual([
    3, 1, 2, 1, 1,
  ])
  expect(data.drafts[0].isNew).toBe(false)
})
it('gruppiert Quellen nach Spot, schützt vorhandene Entwürfe und schreibt nur ausgewählte Felder', async () => {
  const b = {...row, _id: 'b'}
  const client = {fetch: vi.fn().mockResolvedValue([row, draft, b]), action: vi.fn()}
  const changes = assignments(dashboard([draft, b]).missing)
  await saveSources(client as unknown as SanityClient, changes)
  const actions = client.action.mock.calls[0][0]
  expect(actions).toHaveLength(2)
  expect(actions[0]).toMatchObject({
    draftId: 'drafts.a',
    publishedId: 'a',
    patch: {ifRevisionID: 'r'},
  })
  expect(Object.keys(actions[0].patch.set)).toEqual([
    'image.credit',
    'image.creditUrl',
    'gallery[_key=="test"].credit',
    'gallery[_key=="test"].creditUrl',
  ])
  expect(actions[1].draftId).toBe('drafts.b')
  expect(
    actions.every((a: {actionType: string}) => a.actionType === 'sanity.action.document.edit'),
  ).toBe(true)
})
it('verhindert die Zuordnung nach paralleler Bearbeitung', async () => {
  const client = {fetch: vi.fn().mockResolvedValue([row, draft]), action: vi.fn()}
  await expect(
    saveSources(client as unknown as SanityClient, assignments(dashboard([row]).missing)),
  ).rejects.toThrow(/geändert/)
  expect(client.action).not.toHaveBeenCalled()
})
it('akzeptiert Maps-Links mit Aufzählung und erkennt doppelte und ungültige Zeilen', () => {
  expect(
    parseUrls(
      '1. https://google.de/maps/test\n• https://maps.app.goo.gl/a\nhttps://google.de/maps/test\nhttps://google.com/other\nText',
    ),
  ).toEqual({
    urls: ['https://google.de/maps/test', 'https://maps.app.goo.gl/a'],
    duplicates: 1,
    invalid: [4, 5],
  })
})
it('vergleicht Artikel mit gleich vielen aber unterschiedlichen Links', () => {
  const card = (id: string) => ({_type: 'spotCard', restaurantRef: {_ref: id}})
  expect(
    articleIssues({title: 'A', titleDe: 'B', content: [card('a')], contentDe: [card('b')]}),
  ).toEqual(['Verknüpfungen in Deutsch und Englisch weichen ab'])
})
it('zählt nur eindeutige passende Plätze und kennzeichnet vorübergehend geschlossene Spots', () => {
  const spots = new Map([
    ['a', {area: 'x', isOpen: false}],
    ['b', {area: 'x', name: 'B', isClosed: true}],
    ['c', {area: 'y'}],
  ])
  expect(checkRanking(['a', 'b', 'b', 'c'], spots, 'bezirk', 'x').valid).toBe(0)
})
it('erkennt Ganztageszeiten und bewahrt unbekannte Zeiten für die manuelle Prüfung', () => {
  const week = parseWeek([
    {days: 'Mon-Fri', hours: '24Stundengeöffnet'},
    {days: 'Sat-Sun', hours: '24/7'},
  ])!
  expect(serializeWeek(week)).toMatchObject([{days: 'Mon–Sun', hours: '24 Stunden geöffnet'}])
  expect(
    parseWeek([
      {days: 'Mon', hours: '24/7'},
      {days: 'Mon', hours: '10:00–15:00'},
    ]),
  ).toBeNull()
  expect(parseWeek([{days: 'Tue', hours: '10:80–14:00'}])).toBeNull()
})

it('führt gelöste Fotoaufgaben als Entwurf zur Freigabe und lässt unbekannte Tage offen', () => {
  const solved = {
    ...draft,
    gallery: [],
    image: {...image, credit: 'Foto: Eat This', creditUrl: 'https://www.eatthisdot.com/'},
    openingHours: [{days: 'Mon-Sat', hours: '10:00–15:00'}],
  }
  const data = dashboard([row, solved])
  expect(data.missing).toHaveLength(0)
  expect(data.drafts[0].ready).toBe(true)
  expect(data.hours[0].problems).toEqual(['Ohne Zeitangabe · So'])
  expect(dashboard([draft]).drafts[0].ready).toBe(false)
})

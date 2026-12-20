import {googleProfile, isOwnerPhoto} from '../../nextjs/scripts/lib/photo-curation'
import type {SanityClient} from 'sanity'
import {ownCredit, canConfirmOwn, isOwn, type Photo, type Spot} from './spotPhotos'

export type Source = typeof ownCredit
export type Picture = {
  id: string
  spot: Spot
  photo: Photo
  label: string
  doc: string
  rev?: string
  key?: string
}

export function pictures(spot: Spot, doc = '', rev?: string): Picture[] {
  const entries: Picture[] = []
  function append(photo: Photo, label: string, key?: string) {
    if (!photo.asset?._ref || photo._upload) return
    const id = JSON.stringify([doc, key, photo.asset._ref, photo.credit, photo.creditUrl, rev])
    entries.push({spot, photo, doc, rev, id, label, key})
  }
  if (spot.image) append(spot.image, 'Hauptbild')
  spot.gallery?.forEach((photo, i) => {
    if (photo._key) append(photo, 'Galerie ' + (i + 1), photo._key)
  })
  return entries
}

export function sourceAllowed(photo: Photo, spot: Spot, published?: Spot) {
  if (isOwn(photo)) return true
  const ref = photo.asset?._ref
  if (!ref || !photo.credit?.startsWith('Foto: ') || !googleProfile(photo.creditUrl)) return false
  if (!spot.googlePlaceId || !spot.name) return false
  const author = photo.credit.slice(6)
  if (photo.googleImport)
    return photo.googleImport === spot.googlePlaceId + '/' + ref && isOwnerPhoto(author, spot.name)
  const words = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .split(/[^a-z0-9]+/)
  const names = words(spot.name)
  if (
    !isOwnerPhoto(author, spot.name) &&
    !words(author).some(
      (word) =>
        word.length >= 3 &&
        ![
          'restaurant',
          'cafe',
          'bar',
          'berlin',
          'pizza',
          'coffee',
          'the',
          'und',
          'bakery',
          'bistro',
          'grill',
          'kitchen',
          'gmbh',
        ].includes(word) &&
        names.includes(word),
    )
  )
    return false
  // Bestehende Google-Fotos bleiben nur beim ursprünglichen Spot mit identischem Nachweis gültig.
  return (
    !!published &&
    published.googlePlaceId === spot.googlePlaceId &&
    [published.image, ...(published.gallery ?? [])].some(
      (item) =>
        item?.asset?._ref === ref &&
        item.credit === photo.credit &&
        item.creditUrl === photo.creditUrl,
    )
  )
}

export async function validatePhotos(spot: Spot & {_id?: string}, client: SanityClient) {
  const entries = [spot.image, ...(spot.gallery ?? [])].filter((p): p is Photo => !!p?.asset?._ref)
  const legacy = entries.some((p) => !p.googleImport && googleProfile(p.creditUrl))
  const published =
    legacy && spot._id
      ? await client.fetch<Spot | null>(
          '*[_id==$id][0]{googlePlaceId,image,gallery}',
          {id: spot._id.replace(/^drafts\./, '')},
          {perspective: 'published'},
        )
      : undefined
  if (entries.some((p) => !sourceAllowed(p, spot, published ?? undefined)))
    return 'Fotoquelle prüfen. Erlaubt sind eigene Aufnahmen und Google-Importe dieses Spots.'
  return true
}

export type Assignment = {picture: Picture; source: Source}

export function assignments(items: Picture[]): Assignment[] {
  return items.filter((p) => canConfirmOwn(p.photo)).map((p) => ({picture: p, source: ownCredit}))
}

// Die Auswahl gilt für die beim Anklicken sichtbare Bildfassung. Bei
// parallelen Änderungen erneut laden, bevor eine andere Quelle gesetzt wird.
export async function saveSources(client: SanityClient, changes: Assignment[]) {
  if (!changes.length) return
  const byDoc = new Map<string, DraftFields>()
  for (const {
    picture: {doc, rev, key, photo},
    source,
  } of changes) {
    if (
      source.credit !== ownCredit.credit ||
      source.creditUrl !== ownCredit.creditUrl ||
      !canConfirmOwn(photo)
    )
      throw Error('Diese Quelle kann nicht überschrieben werden.')
    const patch = byDoc.get(doc) ?? {rev, set: {} as Record<string, string>}
    const path = key ? 'gallery[_key==' + JSON.stringify(key) + ']' : 'image'
    patch.set[path + '.credit'] = source.credit
    patch.set[path + '.creditUrl'] = source.creditUrl
    byDoc.set(doc, patch)
  }
  await saveDrafts(client, byDoc)
}

type DraftFields = {rev?: string; set: Record<string, unknown>}
export async function saveDrafts(client: SanityClient, byDoc: Map<string, DraftFields>) {
  const ids = [...byDoc.keys()].map((id) => id.replace(/^drafts\./, ''))
  const rows = await client.fetch<{_id: string; _rev: string}[]>(
    '*[_id in $ids]{_id,_rev}',
    {ids: ids.flatMap((id) => [id, 'drafts.' + id])},
    {perspective: 'raw'},
  )
  const actions = ids.map((publishedId) => {
    const draftId = 'drafts.' + publishedId
    const draft = rows.find((d) => d._id === draftId)
    const current = draft ?? rows.find((d) => d._id === publishedId)
    const patch = current && byDoc.get(current._id)
    if (!patch || patch.rev !== current?._rev)
      throw Error('Ein Spot wurde inzwischen geändert. Bitte neu laden und die Auswahl prüfen.')
    return {
      actionType: 'sanity.action.document.edit' as const,
      draftId,
      publishedId,
      patch: {set: patch.set, ...(draft && {ifRevisionID: draft._rev})},
    }
  })
  await client.action(actions)
}

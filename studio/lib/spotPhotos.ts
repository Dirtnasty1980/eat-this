import {insert, set, setIfMissing, unset, type FormPatch} from 'sanity'
import type {SanityImageCrop, SanityImageHotspot} from '@sanity/image-url'
import {OWN_PHOTO_CREDIT, OWN_PHOTO_URL} from './ownPhoto'

export type Photo = {
  _key?: string
  asset?: {_ref: string}
  googleImport?: string
  credit?: string
  creditUrl?: string
  alt?: string
  crop?: SanityImageCrop
  hotspot?: SanityImageHotspot
  _upload?: unknown
}

export type Spot = {
  district?: string
  isClosed?: boolean
  name?: string
  googlePlaceId?: string
  image?: Photo
  gallery?: Photo[]
}

export const ownCredit = {credit: OWN_PHOTO_CREDIT, creditUrl: OWN_PHOTO_URL}

export const ownSources = {
  names: [ownCredit.credit, 'Eat This'],
  urls: ['https://eatthisdot.com', 'https://www.eatthisdot.com'].flatMap((domain) =>
    ['', '/', '/about', '/about/', '/map', '/map/'].map((path) => domain + path),
  ),
}

export function isOwn(photo: Photo) {
  return (
    !photo.googleImport &&
    ownSources.names.includes(photo.credit ?? '') &&
    ownSources.urls.includes(photo.creditUrl ?? '')
  )
}

export function canConfirmOwn(photo: Photo) {
  return (
    !photo.googleImport &&
    !isOwn(photo) &&
    (!photo.credit || ownSources.names.includes(photo.credit)) &&
    (!photo.creditUrl || photo.creditUrl === ownCredit.creditUrl)
  )
}

export function promotePhoto(spot: Spot, key: string): FormPatch[] {
  const selected = spot.gallery?.find((photo) => photo._key === key)
  if (!selected?.asset?._ref || selected._upload || spot.image?._upload) return []
  const {_key, ...main} = selected
  const path = ['gallery', {_key: key}]
  return [
    set(main, ['image']),
    spot.image?.asset?._ref ? set({...spot.image, _key}, path) : unset(path),
  ]
}

// Einzelbildeditor nur für Ausschnitt, Fokus und Alternativtext.
// Upload, Bildwechsel und Entfernen laufen über die eigenen Bedienelemente.
export function editorPatches(patches: FormPatch[]) {
  return patches.filter((p) => ['crop', 'hotspot', 'alt'].includes(String(p.path[0])))
}

export type NewPhoto = typeof ownCredit & {assetId: string; alt?: string}

export function newImages(spot: Spot, photos: NewPhoto[]) {
  const seen = new Set([spot.image, ...(spot.gallery ?? [])].map((p) => p?.asset?._ref))
  return photos.flatMap(({assetId, ...source}) => {
    if (!assetId || !isOwn(source) || seen.has(assetId)) return []
    seen.add(assetId)
    return [{_type: 'image', asset: {_type: 'reference', _ref: assetId}, ...source}]
  })
}

export function galleryImage(photo: ReturnType<typeof newImages>[number]) {
  return {...photo, _key: crypto.randomUUID().replace(/-/g, '').slice(0, 12)}
}

export function addPhotos(spot: Spot, photos: NewPhoto[]) {
  const fresh = newImages(spot, photos)
  const patches: FormPatch[] = []
  const added = fresh.length
  if (fresh.length && !spot.image?.asset && !spot.image?._upload) {
    patches.push(set(fresh.shift()!, ['image']))
  }
  if (fresh.length) {
    const items = fresh.map(galleryImage)
    patches.push(setIfMissing([], ['gallery']), insert(items, 'after', ['gallery', -1]))
  }
  return {patches, added}
}

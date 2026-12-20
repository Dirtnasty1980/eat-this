import {unknownDays} from '../lib/openingHours'
import {checkRanking, linksDiffer} from '../lib/editorChecks'
import {sourceAllowed, pictures, type Picture} from '../lib/photoSources'
import type {Spot} from '../lib/spotPhotos'

const active = '_type=="restaurant" && isOpen!=false'
export const SPOT_FILTERS = {
  noPhoto: active + ' && !defined(image.asset)',
  noTip: active + ' && (!defined(tip)|| tip=="")',
  noCategory: active + ' && count(coalesce(categories,[]))==0',
  tempClosed: active + ' && isClosed==true',
  closed: '_type=="restaurant" && isOpen==false',
}

export const labels = {
  restaurant: 'Spot',
  newsArticle: 'Artikel',
  mustEat: 'Must Eat',
  bezirk: 'Bezirk',
  category: 'Kategorie',
  staticPage: 'Seite',
}
export type Kind = keyof typeof labels
export const types = Object.keys(labels) as Kind[]
export type Entry = Spot & {
  _id: string
  _type: Kind
  _rev: string
  _updatedAt: string
  title: string
  isOpen?: boolean
  isClosed?: boolean
  openingHours?: {days?: string; hours?: string}[]
  noTip?: boolean
  noCategory?: boolean
  area?: string
  linksDe?: string[]
  linksEn?: string[]
  tipEn?: string
  problems?: string[]
  top?: string[]
  categories?: string[]
  pack?: boolean
  order?: number
}
export const photoFields = '_key,asset,googleImport,credit,creditUrl,alt,hotspot,crop,_upload'
export const DASHBOARD_QUERY = `*[_type in ${JSON.stringify(types)} && !(_id in path("versions.**"))] | order(_updatedAt desc){
 _id,_type,_rev,_updatedAt,name,"title":coalesce(name,titleDe,title,restaurantRef->name,"Ohne Titel"),
 _type=="restaurant"=>{
   isOpen,isClosed,"noTip":!defined(tip)||tip=="","noCategory":count(coalesce(categories,[]))==0,
   googlePlaceId,tipEn,openingHours[]{days,hours},"area":bezirkRef._ref,"categories":categories[]._ref,
   image{${photoFields}},gallery[]{${photoFields}},
   "problems":array::compact([select(length(seo.metaTitle)>60 || length(seo.metaTitleEn)>60=>"Google-Titel zu lang"),
   select(!defined(name)||!defined(slug.current)||!defined(lat)||!defined(lng)=>"Name, Adresse der Seite oder Koordinaten fehlen"),
   select(!defined(description)||description==""||!defined(shortDescription)||shortDescription==""=>"Deutsch prüfen"),
   select(!defined(descriptionEn)||descriptionEn==""||!defined(shortDescriptionEn)||shortDescriptionEn==""|| (defined(tip)&&!defined(tipEn))=>"Englisch prüfen")])
 },
 _type=="mustEat"=>{order},
 _type in ["bezirk","category"]=>{"top":topSpots[]._ref,"pack":defined(packPreview._ref)},
 _type=="newsArticle"=>{
   "linksDe":contentDe[_type in ["spotCard","mustEatCard","articleCard"]]{"id":coalesce(restaurantRef._ref,mustEatRef._ref,articleRef._ref,"")}[].id,
   "linksEn":content[_type in ["spotCard","mustEatCard","articleCard"]]{"id":coalesce(restaurantRef._ref,mustEatRef._ref,articleRef._ref,"")}[].id,
   "problems" :array::compact([
   select(!defined(image.asset)||!defined(slug.current)=>"Aufmacher oder Adresse der Seite fehlt"),
   select(!defined(title)||title==""||count(coalesce(content,[]))==0|| (defined(excerptDe)&&!defined(excerpt))=>"Englisch prüfen"),
   select(!defined(titleDe)||titleDe==""||count(coalesce(contentDe,[]))==0=>"Deutsch prüfen")
 ])}
}`

export const baseId = (id: string) => id.replace(/^drafts\./, '')
export function dashboard(rows: Entry[]) {
  const published = new Set(rows.filter((r) => !r._id.startsWith('drafts.')).map((r) => r._id))
  const draftRows = rows
    .filter((r) => r._id.startsWith('drafts.'))
    .map((r) => ({...r, isNew: !published.has(baseId(r._id))}))
  const draftIds = new Set(draftRows.map((r) => baseId(r._id)))
  const all = rows.filter((r) => !draftIds.has(r._id))
  const byId = new Map(all.map((r) => [baseId(r._id), r]))
  const group = (kind: Kind) => all.filter((r) => r._type === kind)
  const restaurants = group('restaurant')
  const activeSpots = restaurants.filter((r) => r.isOpen !== false)
  const photos: Picture[] = activeSpots.flatMap((r) => pictures(r, r._id, r._rev))
  const originals = new Map(rows.filter((r) => published.has(r._id)).map((r) => [r._id, r]))
  const missing = photos.filter(
    (p) => !sourceAllowed(p.photo, p.spot, originals.get(baseId(p.doc))),
  )
  const withoutPhoto = activeSpots.filter((s) => !s.image?.asset)
  const noTips = activeSpots.filter((s) => s.noTip)
  const unassigned = activeSpots.filter((s) => s.noCategory)
  const paused = activeSpots.filter((s) => s.isClosed)
  const hours = activeSpots.flatMap((row) => {
    const days = unknownDays(row.openingHours)
    if (days?.length === 0) return []
    const note = days
      ? 'Ohne Zeitangabe · ' + days.map((d) => d.slice(0, 2)).join(', ')
      : 'Zeiten manuell prüfen'
    return [{...row, problems: [note]}]
  })
  const issues = all.flatMap((row) => {
    if (row.isOpen === false) return []
    const problems = [...(row.problems ?? [])]
    if (row._type === 'category' && !row.pack) problems.push('Beispielkarte fehlt')
    if (row.top?.length)
      problems.push(...checkRanking(row.top, byId, row._type, baseId(row._id)).messages)
    if (row._type === 'newsArticle' && linksDiffer(row.linksDe, row.linksEn))
      problems.push('Verknüpfungen prüfen')
    return problems.length ? [{...row, problems}] : []
  })
  const incomplete = new Set(missing.map((p) => p.doc))
  const drafts = draftRows.map((row) => {
    const problems = [...(issues.find((i) => i._id === row._id)?.problems ?? [])]
    if (incomplete.has(row._id)) problems.push('Fotoquelle fehlt')
    if (withoutPhoto.some((s) => s._id === row._id)) problems.push('Hauptbild fehlt')
    if (row.noCategory) problems.push('Kategorie fehlt')
    if (row.noTip) problems.push('Tipp fehlt')
    return {
      ...row,
      problems,
      ready: problems.length === 0 && ['restaurant', 'newsArticle'].includes(row._type),
    }
  })
  return {
    hours,
    all,
    photos,
    missing,
    issues,
    drafts,
    withoutPhoto,
    noTips,
    unassigned,
    paused,
    spots: restaurants.length,
    articles: group('newsArticle').length,
    mustEats: group('mustEat').length,
    bezirke: group('bezirk').length,
    categories: group('category').length,
    pages: group('staticPage').length,
    occupied: [...new Set(activeSpots.flatMap((s) => (s.area ? [s.area] : [])))],
    noPhoto: withoutPhoto.length,
    photoSource: incomplete.size,
    noTip: noTips.length,
    noCategory: unassigned.length,
    tempClosed: paused.length,
    closed: restaurants.length - activeSpots.length,
  }
}
export type Dashboard = ReturnType<typeof dashboard>

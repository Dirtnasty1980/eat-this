type RankedSpot = {
  name?: string
  isOpen?: boolean
  isClosed?: boolean
  area?: string
  categories?: string[]
}
export function checkRanking(
  ids: string[],
  spots: Map<string, RankedSpot>,
  kind: string,
  group: string,
) {
  const unavailable: string[] = []
  const paused: string[] = []
  const unique = new Set(ids)
  for (const id of unique) {
    const spot = spots.get(id)
    if (
      !spot ||
      spot.isOpen === false ||
      !(kind === 'bezirk' ? spot.area === group : spot.categories?.includes(group))
    )
      unavailable.push(spot?.name ?? 'Nicht verfügbar')
    else if (spot.isClosed) paused.push(spot.name ?? 'Unbenannter Spot')
  }
  const valid = unique.size - unavailable.length - paused.length
  const messages: string[] = []
  if (unavailable.length) messages.push('Nicht in der Liste sichtbar · ' + unavailable.join(', '))
  if (paused.length) messages.push('Vorübergehend geschlossen · ' + paused.join(', '))
  if (ids.length && valid < 3)
    messages.push('Unter drei gültigen Plätzen bleibt die Bestenliste ausgeblendet.')
  return {valid, messages}
}

type Block = Record<string, unknown>
const fields: Record<string, string> = {
  spotCard: 'restaurantRef',
  mustEatCard: 'mustEatRef',
  articleCard: 'articleRef',
}
export function references(blocks?: Block[]) {
  return (blocks ?? []).flatMap((b) => {
    const field = fields[String(b._type)]
    if (!field) return []
    return [(b[field] as {_ref?: string} | undefined)?._ref ?? '']
  })
}
export function linksDiffer(de?: string[], en?: string[]) {
  return JSON.stringify([...(de ?? [])].sort()) !== JSON.stringify([...(en ?? [])].sort())
}
export function articleIssues(doc: {
  titleDe?: string
  title?: string
  excerptDe?: string
  excerpt?: string
  content?: Block[]
  contentDe?: Block[]
}) {
  const issues: string[] = []
  if (!doc.titleDe?.trim() || !doc.contentDe?.length) issues.push('Deutsch prüfen')
  if (!doc.title?.trim() || !doc.content?.length) issues.push('Englisch prüfen')
  if (!!doc.excerptDe?.trim() !== !!doc.excerpt?.trim())
    issues.push('Teaser in beiden Sprachen ergänzen')
  if (linksDiffer(references(doc.contentDe), references(doc.content)))
    issues.push('Verknüpfungen in Deutsch und Englisch weichen ab')
  return issues
}

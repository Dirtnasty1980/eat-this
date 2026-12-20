import {useEffect, useState} from 'react'
import {Card, Stack, Text} from '@sanity/ui'
import {useClient, useFormValue, type ArrayOfObjectsInputProps} from 'sanity'
import {checkRanking} from '../lib/editorChecks'
type Row = {
  _id: string
  name: string
  area?: string
  categories?: string[]
  isOpen?: boolean
  isClosed?: boolean
}

export function TopSpotsInput(props: ArrayOfObjectsInputProps) {
  const client = useClient({apiVersion: '2025-02-19'})
  const group = String(useFormValue(['_id']) ?? '').replace(/^drafts\./, '')
  const kind = String(useFormValue(['_type']))
  const ids = JSON.stringify(
    ((props.value ?? []) as {_ref?: string}[]).map((r) => r._ref).filter(Boolean),
  )
  const [result, store] = useState<{key: string; rows?: Row[]}>()
  useEffect(() => {
    let active = true
    if (ids === '[]') return
    client
      .fetch<Row[]>(
        '*[_type=="restaurant" && _id in $ids]{_id,name,isOpen,isClosed,"area":bezirkRef._ref,"categories":categories[]._ref}',
        {ids: JSON.parse(ids)},
        {perspective: 'published'},
      )
      .then((rows) => {
        if (active) store({key: ids, rows})
      })
      .catch(() => {
        if (active) store({key: ids})
      })
    return () => {
      active = false
    }
  }, [client, ids])
  const data = result?.key === ids ? result : undefined
  const check =
    data?.rows &&
    checkRanking(JSON.parse(ids), new Map(data.rows.map((row) => [row._id, row])), kind, group)
  return (
    <Stack gap={3}>
      {ids !== '[]' && (
        <Card radius={2} padding={3} tone={check?.messages.length ? 'caution' : 'transparent'}>
          <Stack gap={2}>
            <Text size={1} weight="semibold">
              {check
                ? check.valid + ' gültig · ab drei Plätzen sichtbar'
                : data
                  ? 'Liste konnte nicht geprüft werden.'
                  : 'Prüfe Plätze …'}
            </Text>
            {check?.messages.map((m) => (
              <Text key={m} size={1}>
                {m}
              </Text>
            ))}
          </Stack>
        </Card>
      )}
      {props.renderDefault(props)}
    </Stack>
  )
}

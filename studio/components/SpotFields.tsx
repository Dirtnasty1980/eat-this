import {useEffect, useState} from 'react'
import {Button, Card, Flex, Select, Spinner, Text} from '@sanity/ui'
import {set, unset, useClient, type ObjectInputProps, type BooleanInputProps} from 'sanity'
import {useSpotForm} from './PhotoInputs'

type Option = {_id: string; name: string; nameEn?: string}
const config = {apiVersion: '2025-02-19'}
export function useOptions(kind: 'bezirk' | 'category') {
  const client = useClient(config)
  const [options, store] = useState<Option[]>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    client
      .fetch<Option[]>(
        '*[_type==$kind] | order(name asc){_id,name,nameEn}',
        {kind},
        {perspective: 'published'},
      )
      .then((data) => {
        if (active) store(data)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [client, kind, attempt])
  const title = kind === 'bezirk' ? 'Bezirke' : 'Kategorien'
  const fallback = failed ? (
    <Card padding={3} tone="caution" radius={2}>
      <Flex align="center" wrap="wrap" gap={2}>
        <Text size={1}>{title} konnten nicht geladen werden.</Text>
        <Button
          text="Erneut versuchen"
          mode="ghost"
          onClick={() => {
            fail(false)
            retry(attempt + 1)
          }}
        />
      </Flex>
    </Card>
  ) : options ? (
    <Text size={1}>Noch keine {title} angelegt.</Text>
  ) : (
    <Spinner muted />
  )
  return {options, fallback}
}

export function BezirkDropdownInput(props: ObjectInputProps) {
  const form = useSpotForm()
  const {options, fallback} = useOptions('bezirk')
  if (!options?.length) return fallback
  const id = String(props.value?._ref ?? '')
  const previous = options.find((b) => b._id === id)
  return (
    <Select
      aria-label="Bezirk"
      disabled={props.readOnly || form?.readOnly}
      value={id}
      onChange={(event) => {
        const selected = options.find((b) => b._id === event.currentTarget.value)
        const ref = selected ? {_ref: selected._id, _type: 'reference'} : undefined
        if (!form) {
          props.onChange(ref ? set(ref) : unset())
          return
        }
        const patches = [ref ? set(ref, ['bezirkRef']) : unset(['bezirkRef'])]
        if (!form.spot.district || form.spot.district === previous?.name) {
          patches.push(selected ? set(selected.name, ['district']) : unset(['district']))
        }
        form.change(patches)
      }}
    >
      <option value="">Bezirk wählen</option>
      {options.map((b) => (
        <option key={b._id} value={b._id}>
          {b.name}
        </option>
      ))}
    </Select>
  )
}

export function StatusInput(props: BooleanInputProps) {
  const form = useSpotForm()
  if (!form) return props.renderDefault(props)
  const current = props.value === false ? 'closed' : form.spot.isClosed ? 'paused' : 'open'
  return (
    <Select
      aria-label="Status des Spots"
      disabled={props.readOnly || form.readOnly}
      value={current}
      onChange={(e) => {
        const value = e.currentTarget.value
        form.change([set(value !== 'closed', ['isOpen']), set(value === 'paused', ['isClosed'])])
      }}
    >
      <option value="open">Geöffnet</option>
      <option value="paused">Vorübergehend geschlossen</option>
      <option value="closed">Dauerhaft geschlossen</option>
    </Select>
  )
}

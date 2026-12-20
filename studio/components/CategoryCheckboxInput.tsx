import {Checkbox, Flex, Text} from '@sanity/ui'
import {insert, setIfMissing, unset, type ArrayOfObjectsInputProps} from 'sanity'
import {useOptions} from './SpotFields'

export function CategoryCheckboxInput(props: ArrayOfObjectsInputProps) {
  const {options, fallback} = useOptions('category')
  if (!options?.length) return fallback
  const items = (props.value ?? []) as {_key: string; _ref: string}[]
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(min(158px,100%),1fr))',
        gap: 6,
      }}
    >
      {options.map((c) => {
        const existing = items.find((r) => r._ref === c._id)
        return (
          <Flex as="label" align="center" gap={2} paddingY={2} key={c._id}>
            <Checkbox
              checked={!!existing}
              disabled={props.readOnly}
              onChange={() => {
                if (existing) props.onChange(unset([{_key: existing._key}]))
                else
                  props.onChange([
                    setIfMissing([]),
                    insert(
                      [{_type: 'reference', _key: crypto.randomUUID(), _ref: c._id}],
                      'after',
                      [-1],
                    ),
                  ])
              }}
            />
            <Text size={1}>{c.name}</Text>
          </Flex>
        )
      })}
    </div>
  )
}

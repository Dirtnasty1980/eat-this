import {Button, Card, Flex, Text} from '@sanity/ui'
import {assignments, type Assignment, type Picture} from '../lib/photoSources'

export function SourceActions({
  items,
  onApply,
  onCancel,
  busy = false,
}: {
  items: Picture[]
  onApply: (changes: Assignment[]) => void
  onCancel: () => void
  busy?: boolean
}) {
  const changes = assignments(items)
  return (
    <Card tone="primary" padding={3} radius={3} border>
      <Flex align="center" gap={2} wrap="wrap" justify="space-between">
        <Text size={1} weight="semibold">
          {items.length} ausgewählt
        </Text>
        <Button
          mode="bleed"
          text="Auswahl aufheben"
          fontSize={1}
          disabled={busy}
          onClick={onCancel}
        />
        <Button
          tone="primary"
          text="Als eigene Fotos bestätigen"
          loading={busy}
          disabled={busy || !changes.length || changes.length !== items.length}
          onClick={() => onApply(changes)}
        />
      </Flex>
    </Card>
  )
}

import {useEffect, useId, useState} from 'react'
import {Box, Button, Dialog, Flex, Stack, Text, TextInput} from '@sanity/ui'
import {useClient} from 'sanity'
import {ownCredit, ownSources, type NewPhoto} from '../lib/spotPhotos'

type Asset = {_id: string; url: string; originalFilename?: string; altText?: string}
const pageSize = 36
const clientConfig = {apiVersion: '2024-01-01'}

export function PhotoLibrary({
  exclude,
  onAdd,
  onClose,
}: {
  exclude: string[]
  onAdd: (photos: NewPhoto[]) => void
  onClose: () => void
}) {
  const client = useClient(clientConfig)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const [assets, setAssets] = useState<Asset[]>([])
  const [selected, setSelected] = useState<Asset[]>([])
  const [status, setStatus] = useState('Lädt …')
  const ids = JSON.stringify(exclude)
  useEffect(() => {
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const own = await client.fetch<{main?: string; gallery?: string[]}[]>(
          `*[_type == "restaurant"]{
          "main": select(image.credit in $names && image.creditUrl in $urls && !defined(image.googleImport) => image.asset._ref),
          "gallery": gallery[credit in $names && creditUrl in $urls && !defined(googleImport)].asset._ref
          }`,
          ownSources,
          {signal: abort.signal, perspective: 'published'},
        )
        const allowed = [
          ...new Set(own.flatMap((s) => [s.main, ...(s.gallery ?? [])]).filter(Boolean)),
        ]
        const results = await client.fetch<Asset[]>(
          `*[_type == "sanity.imageAsset" && _id in $allowed && !(_id in $exclude) &&
            ($term == "*" || originalFilename match $term || altText match $term || title match $term)]
            | order(_createdAt desc, _id asc)[0...$end]{_id, url, originalFilename, altText}`,
          {allowed, exclude: JSON.parse(ids), term: query.trim() + '*', end: limit + 1},
          {signal: abort.signal},
        )
        if (abort.signal.aborted) return
        setAssets(results)
        setStatus(results.length ? '' : 'Keine passenden Fotos gefunden.')
      } catch {
        if (!abort.signal.aborted) setStatus('Mediathek konnte nicht geladen werden.')
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [client, ids, query, limit])

  return (
    <Dialog
      id={useId()}
      header="Eigene Fotos"
      width={2}
      onClose={onClose}
      footer={
        <Flex padding={3} justify="flex-end">
          <Button
            tone="primary"
            disabled={!selected.length}
            text={`Auswahl hinzufügen (${selected.length})`}
            onClick={() =>
              onAdd(
                selected.map(({_id, altText}) => ({
                  assetId: _id,
                  ...ownCredit,
                  ...(altText && {alt: altText}),
                })),
              )
            }
          />
        </Flex>
      }
    >
      <Stack padding={3} gap={3}>
        <TextInput
          placeholder="Nach Dateiname oder Motiv suchen"
          aria-label="Fotos suchen"
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value)
            setLimit(pageSize)
          }}
        />
        <Text size={1} muted>
          Nur bestätigte eigene Fotos · In Klickreihenfolge hinzufügen
        </Text>
        {status && <Text size={1}>{status}</Text>}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
            gap: 6,
          }}
        >
          {assets.slice(0, limit).map((asset) => {
            const index = selected.findIndex((a) => a._id === asset._id)
            return (
              <Button
                key={asset._id}
                mode="ghost"
                tone={index < 0 ? 'default' : 'primary'}
                padding={1}
                aria-pressed={index >= 0}
                selected={index >= 0}
                onClick={() =>
                  setSelected(
                    index < 0 ? [...selected, asset] : selected.filter((a) => a._id !== asset._id),
                  )
                }
              >
                <Stack gap={2}>
                  <img
                    src={asset.url + '?w=280&h=210&fit=crop&auto=format'}
                    loading="lazy"
                    alt=""
                    style={{width: '100%', aspectRatio: '4/3', display: 'block'}}
                  />
                  <Box paddingBottom={1}>
                    <Text size={0} textOverflow="ellipsis">
                      {index >= 0 && `${index + 1} · `}
                      {asset.altText || asset.originalFilename || 'Foto'}
                    </Text>
                  </Box>
                </Stack>
              </Button>
            )
          })}
        </div>
        {assets.length > limit && (
          <Button mode="ghost" text="Mehr anzeigen" onClick={() => setLimit(limit + pageSize)} />
        )}
      </Stack>
    </Dialog>
  )
}

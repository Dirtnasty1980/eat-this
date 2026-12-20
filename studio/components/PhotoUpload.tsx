import {useEffect, useRef, useState, type ReactNode} from 'react'
import {Button, Card, Flex, Stack, Text} from '@sanity/ui'
import {UploadIcon} from '@sanity/icons'
import {useClient, useGetFormValue, type ObjectInputProps} from 'sanity'
import {addPhotos, ownCredit, type NewPhoto, type Spot} from '../lib/spotPhotos'
import {PhotoLibrary} from './PhotoLibrary'

type Upload = {input: File}
type Failed = Upload & {error: string}

async function upload(client: ReturnType<typeof useClient>, {input}: Upload): Promise<NewPhoto> {
  if (input.type && !input.type.startsWith('image/')) throw new Error('Keine Bilddatei.')
  const asset = await client.assets.upload('image', input, {filename: input.name})
  return {assetId: asset._id, ...ownCredit}
}

// Der Upload bleibt beim Wechsel des Reiters am Spot. Erst am Ende den
// aktuellen Stand lesen, damit ein inzwischen gewähltes Hauptbild bleibt.
export function usePhotoBatch({onChange, readOnly}: ObjectInputProps) {
  const getValue = useGetFormValue()
  return useUploads((photos) => {
    const {patches, added} = addPhotos((getValue([]) ?? {}) as Spot, photos)
    if (patches.length) onChange(patches)
    return added
  }, readOnly)
}

export function useUploads(attach: (photos: NewPhoto[]) => number, readOnly?: boolean) {
  const client = useClient({apiVersion: '2024-01-01'})
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState<Failed[]>([])
  const [message, setMessage] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      active.current?.abort()
    },
    [readOnly],
  )

  function add(photos: NewPhoto[]) {
    if (readOnly || !photos.length) return
    const skipped = photos.length - attach(photos)
    setMessage(skipped ? `${skipped} bereits vorhanden. Übersprungen.` : '')
  }

  async function run(jobs: Upload[]) {
    if (!jobs.length || active.current || readOnly) return
    const controller = new AbortController()
    active.current = controller
    setFailed([])
    setMessage('')
    const complete: NewPhoto[] = []
    const errors: Failed[] = []
    let done = 0
    setProgress(`0 von ${jobs.length} Fotos`)
    try {
      // Kleine Gruppen begrenzen den Speicherbedarf. Die Auswahlreihenfolge bleibt erhalten.
      for (let start = 0; start < jobs.length; start += 3) {
        const group = jobs.slice(start, start + 3)
        const results = await Promise.allSettled(group.map((job) => upload(client, job)))
        if (controller.signal.aborted) return
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') complete.push(result.value)
          else
            errors.push({
              ...group[index],
              error: result.reason?.message || 'Upload fehlgeschlagen.',
            })
        })
        done += results.length
        setProgress(`${done} von ${jobs.length} Fotos`)
      }
      add(complete)
      setFailed(errors)
    } finally {
      if (active.current === controller) {
        active.current = null
        setProgress('')
      }
    }
  }
  return {run, add, progress, message, failed}
}

export function PhotoUpload({
  batch,
  spot,
  children,
  readOnly,
}: {
  batch: ReturnType<typeof usePhotoBatch>
  spot: Spot
  children: ReactNode
  readOnly?: boolean
}) {
  const file = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [library, openLibrary] = useState(false)
  const disabled = readOnly || Boolean(batch.progress)
  function start(inputs: File[]) {
    if (!disabled) void batch.run(inputs.map((input) => ({input})))
  }
  return (
    <div
      onDragOver={(e) => {
        if (!e.currentTarget.contains(e.target as Node) || !e.dataTransfer.types.includes('Files'))
          return
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setDragging(false)
      }}
      onDrop={(e) => {
        if (!e.currentTarget.contains(e.target as Node) || !e.dataTransfer.types.includes('Files'))
          return
        e.preventDefault()
        e.stopPropagation()
        setDragging(false)
        start(Array.from(e.dataTransfer.files))
      }}
    >
      <Stack gap={3}>
        {!readOnly && (
          <Card
            border
            radius={3}
            padding={3}
            tone={dragging ? 'primary' : 'transparent'}
            style={{border: '1px dashed color-mix(in srgb, currentColor 40%, transparent)'}}
          >
            <Stack gap={3}>
              <input
                ref={file}
                type="file"
                accept="image/*"
                aria-label="Bilddateien"
                multiple
                hidden
                disabled={disabled}
                onChange={(e) => {
                  start(Array.from(e.currentTarget.files ?? []))
                  e.currentTarget.value = ''
                }}
              />
              <Flex wrap="wrap" gap={1} align="center">
                <Button
                  icon={UploadIcon}
                  tone="primary"
                  fontSize={1}
                  text="Eigene Fotos auswählen"
                  disabled={disabled}
                  onClick={() => file.current?.click()}
                />
                <Button
                  mode="bleed"
                  fontSize={1}
                  text="Mediathek"
                  disabled={disabled}
                  onClick={() => openLibrary(true)}
                />
              </Flex>
              <Text size={1} muted>
                Nur selbst aufgenommene Fotos hier ablegen. Bilder des Betriebs kommen über den
                Google-Import.
              </Text>
              {library && (
                <PhotoLibrary
                  exclude={[spot.image, ...(spot.gallery ?? [])].flatMap(
                    (p) => p?.asset?._ref ?? [],
                  )}
                  onClose={() => openLibrary(false)}
                  onAdd={(photos) => {
                    batch.add(photos)
                    openLibrary(false)
                  }}
                />
              )}
              {(batch.progress || batch.message) && (
                <div role="status">
                  <Text size={1}>{batch.progress || batch.message}</Text>
                </div>
              )}
              {batch.failed.length > 0 && (
                <Card tone="critical" padding={2} radius={2}>
                  <Stack gap={2}>
                    {batch.failed.map(({input, error}, i) => (
                      <div key={i} style={{overflowWrap: 'anywhere'}}>
                        <Text size={1}>
                          {input.name} · {error}
                        </Text>
                      </div>
                    ))}
                    <Button
                      text="Fehlgeschlagene erneut versuchen"
                      mode="ghost"
                      onClick={() => void batch.run(batch.failed)}
                    />
                  </Stack>
                </Card>
              )}
            </Stack>
          </Card>
        )}
        {children}
      </Stack>
    </div>
  )
}

import {createContext, useContext, useId, useState, type ReactNode} from 'react'
import {Box, Button, Card, Checkbox, Dialog, Flex, Select, Stack, Text} from '@sanity/ui'
import {CropIcon, StarFilledIcon, TrashIcon} from '@sanity/icons'
import {createImageUrlBuilder} from '@sanity/image-url'
import {
  ArrayOfObjectsItem,
  type FieldProps,
  set,
  unset,
  TransformPatches,
  useClient,
  type ArrayOfObjectsInputProps,
  type ObjectInputProps,
} from 'sanity'
import {sanityCroppedSources, sanityImagePosition} from '../../nextjs/lib/sanity-image-presets'
import {pictures, type Assignment} from '../lib/photoSources'
import {SourceActions} from './SourceActions'
import {PhotoUpload, usePhotoBatch} from './PhotoUpload'
import {canConfirmOwn, promotePhoto, editorPatches, type Photo, type Spot} from '../lib/spotPhotos'

export function PhotoPreview({
  photo,
  width = 560,
  ratio = 4 / 3,
}: {
  photo: Photo
  width?: number
  ratio?: number
}) {
  const client = useClient({apiVersion: '2024-01-01'})
  if (!photo.asset?._ref?.startsWith('image-')) return null
  const url = new URL(
    createImageUrlBuilder(client)
      .image({...photo, asset: photo.asset})
      .width(width)
      .auto('format')
      .url(),
  )
  if (photo.hotspot) {
    url.searchParams.set('fp-x', String(photo.hotspot.x))
    url.searchParams.set('fp-y', String(photo.hotspot.y))
  }
  const list = ratio === 20 / 11 ? sanityCroppedSources(url.href, [width], ratio) : undefined
  return (
    <img
      draggable={false}
      src={list?.src ?? url.href}
      alt=""
      style={{
        display: 'block',
        aspectRatio: ratio,
        width: '100%',
        objectFit: 'cover',
        objectPosition: list ? undefined : sanityImagePosition(url.href),
        borderRadius: 4,
      }}
    />
  )
}

export function SpotPhotoInput(props: ObjectInputProps) {
  const photo = props.value as Photo | undefined
  const hasPhoto = Boolean(photo?.asset?._ref)
  return (
    <Stack gap={3}>
      <Flex gap={2} wrap="wrap">
        {hasPhoto && (
          <Button
            icon={CropIcon}
            tone="primary"
            text="Ausschnitt & Fokus"
            disabled={props.readOnly}
            onClick={() => props.onPathFocus(['hotspot'])}
          />
        )}
      </Flex>
      {photo && hasPhoto && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 20fr) minmax(0, 11fr)',
              gap: 12,
            }}
          >
            <Stack gap={2}>
              <PhotoPreview photo={photo} ratio={20 / 11} />
              <Text size={1} muted>
                Map-Liste · 20:11
              </Text>
            </Stack>
            <Stack gap={2}>
              <PhotoPreview photo={photo} ratio={1} />
              <Text size={1} muted>
                Quadrat · 1:1
              </Text>
            </Stack>
          </div>
          <Text size={1} muted>
            Der Rahmen bestimmt den Ausschnitt auf der Spot-Seite. Zieh den Kreis auf das Motiv, das
            auch in kleineren Formaten sichtbar bleiben soll.
          </Text>
          <Text size={1} muted>
            {photo.credit || 'Eigene Aufnahme in der Fotoübersicht bestätigen.'}
          </Text>
        </>
      )}
      <TransformPatches transform={editorPatches}>{props.renderDefault(props)}</TransformPatches>
    </Stack>
  )
}

const Photos = createContext<{
  spot: Spot
  readOnly?: boolean
  batch: ReturnType<typeof usePhotoBatch>
  mainOpen: boolean
  openMain: (open: boolean) => void
  promote: (key: string) => void
  removeMain: () => void
  setSources: (changes: Assignment[]) => void
  change: ObjectInputProps['onChange']
} | null>(null)

export function useSpotForm() {
  return useContext(Photos)
}

export function SpotInput(props: ObjectInputProps) {
  const id = String(props.value?._id ?? '').replace(/^drafts\./, '')
  return <SpotForm key={id} {...props} />
}

function SpotForm(props: ObjectInputProps) {
  const spot = (props.value ?? {}) as Spot
  const [mainOpen, openMain] = useState(false)
  const batch = usePhotoBatch(props)
  function promote(key: string) {
    const patches = promotePhoto(spot, key)
    if (!props.readOnly && patches.length) props.onChange(patches)
  }
  function setSources(changes: Assignment[]) {
    if (props.readOnly) return
    const patches = changes.flatMap(({picture, source}) => {
      const path = picture.key ? ['gallery', {_key: picture.key}] : ['image']
      return [
        set(source.credit, [...path, 'credit']),
        set(source.creditUrl, [...path, 'creditUrl']),
      ]
    })
    if (patches.length) props.onChange(patches)
  }
  function removeMain() {
    if (props.readOnly || spot.image?._upload) return
    const next = spot.gallery?.find((p) => p._key && p.asset?._ref && !p._upload)
    props.onChange(next ? promotePhoto({...spot, image: undefined}, next._key!) : unset(['image']))
    openMain(false)
  }
  return (
    <Photos.Provider
      value={{
        spot,
        batch,
        readOnly: props.readOnly,
        mainOpen,
        openMain,
        promote,
        removeMain,
        setSources,
        change: props.onChange,
      }}
    >
      {props.renderDefault(props)}
    </Photos.Provider>
  )
}

function PhotoEditor({
  title,
  children,
  onClose,
  onRemove,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  onRemove?: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <Dialog
      id={useId()}
      width={1}
      header={title}
      onClose={onClose}
      footer={
        <Flex padding={3} justify="space-between" gap={2} wrap="wrap">
          {onRemove && (
            <Button
              mode="ghost"
              tone="critical"
              icon={TrashIcon}
              text={confirm ? 'Wirklich entfernen?' : 'Vom Spot entfernen'}
              onClick={() => (confirm ? onRemove() : setConfirm(true))}
            />
          )}
          <Button tone="primary" text="Fertig" onClick={onClose} />
        </Flex>
      }
    >
      <Box padding={3}>{children}</Box>
    </Dialog>
  )
}

// Sanity speichert das Hauptbild separat. Sein Feld erscheint nur zum Bearbeiten.
export function MainPhotoField(props: FieldProps) {
  const photos = useContext(Photos)
  if (!photos) return props.renderDefault(props)
  if (!photos.mainOpen) return null
  return (
    <PhotoEditor
      title="Hauptbild"
      onClose={() => photos.openMain(false)}
      onRemove={props.inputProps.readOnly || photos.readOnly ? undefined : photos.removeMain}
    >
      {props.children}
    </PhotoEditor>
  )
}

function Tile({
  photo,
  label,
  onEdit,
  onPromote,
  disabled,
  select,
}: {
  photo: Photo
  label: string
  onEdit: () => void
  onPromote?: () => void
  select?: {checked: boolean; onChange: () => void}
  disabled?: boolean
}) {
  const name = photo.alt || label
  return (
    <Stack gap={1}>
      <div style={{position: 'relative'}}>
        <Button
          style={{width: '100%'}}
          mode="bleed"
          padding={0}
          aria-label={`${name} bearbeiten`}
          title="Ausschnitt und Quelle bearbeiten"
          onClick={onEdit}
        >
          {photo.asset?._ref ? (
            <PhotoPreview photo={photo} width={360} />
          ) : (
            <Box padding={3}>
              <Text size={1}>{photo._upload ? 'Lädt …' : 'Foto fehlt'}</Text>
            </Box>
          )}
        </Button>
        {select && (
          <Card
            as="label"
            padding={2}
            radius={2}
            style={{position: 'absolute', top: 5, left: 5, cursor: 'pointer', display: 'flex'}}
          >
            <Checkbox aria-label={name + ' für Quelle auswählen'} {...select} />
          </Card>
        )}
      </div>
      {onPromote ? (
        <Button
          mode="ghost"
          padding={2}
          fontSize={1}
          text="Als Hauptbild"
          aria-label={`Als Hauptbild wählen – ${name}`}
          disabled={disabled || !photo.asset?._ref || Boolean(photo._upload)}
          onClick={onPromote}
        />
      ) : (
        <Button
          mode="bleed"
          padding={2}
          fontSize={1}
          tone="primary"
          icon={StarFilledIcon}
          text="Hauptbild"
          onClick={onEdit}
        />
      )}
      {photo.asset?._ref && (!photo.credit?.trim() || !photo.creditUrl?.trim()) && (
        <Button text="Quelle prüfen" mode="bleed" tone="caution" fontSize={1} onClick={onEdit} />
      )}
    </Stack>
  )
}

const dragType = 'application/x-eat-this-gallery'

export function GalleryInput(props: ArrayOfObjectsInputProps) {
  const photos = useContext(Photos)
  const [selected, setSelected] = useState<string[]>([])
  if (!photos || props.members.some((member) => member.kind === 'error'))
    return props.renderDefault(props)
  const {spot, batch, promote, openMain} = photos
  const readOnly = props.readOnly || photos.readOnly
  const main = spot.image
  const gallery = spot.gallery ?? []
  const options = pictures(spot)
  const picked = options.filter(
    (p) =>
      selected.includes(p.id) &&
      (!p.key ||
        props.members.some((m) => m.kind === 'item' && m.key === p.key && !m.item.readOnly)),
  )
  function select(key?: string) {
    const item = options.find((p) => p.key === key)
    if (!item || readOnly || !canConfirmOwn(item.photo)) return
    const checked = selected.includes(item.id)
    return {
      checked,
      onChange: () =>
        setSelected(checked ? selected.filter((id) => id !== item.id) : [...selected, item.id]),
    }
  }
  const hasMain = Boolean(main?.asset || main?._upload)
  return (
    <PhotoUpload spot={spot} batch={batch} readOnly={readOnly}>
      {!readOnly && picked.length > 0 && (
        <SourceActions
          items={picked}
          onCancel={() => setSelected([])}
          onApply={(changes) => {
            photos.setSources(changes)
            setSelected([])
          }}
        />
      )}
      {!readOnly && (
        <Text size={1} muted>
          {hasMain
            ? 'Zum Bearbeiten anklicken, zum Sortieren ziehen. Eigene Fotos ohne Quelle ankreuzen.'
            : gallery.length
              ? 'Wähle ein Hauptbild.'
              : 'Das erste Foto wird automatisch das Hauptbild.'}
        </Text>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(126px, 100%), 1fr))',
          gap: 12,
        }}
      >
        {main && hasMain && (
          <Tile select={select()} photo={main} label="Hauptbild" onEdit={() => openMain(true)} />
        )}
        {props.members.map(
          (member) =>
            member.kind === 'item' && (
              <ArrayOfObjectsItem
                {...props}
                member={member}
                key={member.key}
                renderItem={(item) => {
                  const photo = item.value as Photo
                  const locked = readOnly || item.readOnly
                  const key = member.key
                  return (
                    <div
                      draggable={!locked && !photo._upload && !item.open}
                      onDragStart={(e) => {
                        e.dataTransfer.setData(dragType, key)
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragOver={(e) => {
                        if (!locked && e.dataTransfer.types.includes(dragType)) e.preventDefault()
                      }}
                      onDrop={(e) => {
                        if (locked || !e.dataTransfer.types.includes(dragType)) return
                        e.preventDefault()
                        const fromIndex = gallery.findIndex(
                          (p) => p._key === e.dataTransfer.getData(dragType),
                        )
                        if (fromIndex >= 0 && fromIndex !== member.index)
                          props.onItemMove({fromIndex, toIndex: member.index})
                      }}
                    >
                      <Tile
                        select={locked ? undefined : select(key)}
                        photo={photo}
                        label={`Foto ${member.index + 1}`}
                        onEdit={item.onOpen}
                        onPromote={() => promote(key)}
                        disabled={locked || Boolean(main?._upload)}
                      />
                      {item.open && (
                        <PhotoEditor
                          title="Foto bearbeiten"
                          onClose={item.onClose}
                          onRemove={
                            locked
                              ? undefined
                              : () => {
                                  item.onClose()
                                  props.onItemRemove(key)
                                }
                          }
                        >
                          <Stack gap={3}>
                            {gallery.length > 1 && (
                              <Select
                                aria-label="Platz in der Galerie"
                                value={member.index}
                                disabled={locked}
                                onChange={(e) =>
                                  props.onItemMove({
                                    fromIndex: member.index,
                                    toIndex: Number(e.currentTarget.value),
                                  })
                                }
                              >
                                {gallery.map((p, i) => (
                                  <option key={p._key} value={i}>
                                    Galerieplatz {i + 1}
                                  </option>
                                ))}
                              </Select>
                            )}
                            {item.children}
                          </Stack>
                        </PhotoEditor>
                      )}
                    </div>
                  )
                }}
              />
            ),
        )}
      </div>
    </PhotoUpload>
  )
}

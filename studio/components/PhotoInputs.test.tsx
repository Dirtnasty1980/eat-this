import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {ThemeProvider} from '@sanity/ui'
import {buildTheme} from '@sanity/ui/theme'
import {afterEach, expect, it, vi} from 'vitest'
import {
  FormCallbacksProvider,
  FormValueProvider,
  GetFormValueProvider,
  type ArrayOfObjectsInputProps,
  type ArrayOfObjectsItemMember,
  PatchEvent,
  set,
  useFormCallbacks,
  type FieldProps,
  type FormCallbacksValue,
  type ObjectInputProps,
} from 'sanity'
import {GalleryInput, MainPhotoField, SpotInput, SpotPhotoInput} from './PhotoInputs'
import {ownCredit} from '../lib/spotPhotos'

const {client} = vi.hoisted(() => ({
  client: {projectId: 'test', dataset: 'test', assets: {upload: vi.fn()}},
}))
vi.mock('sanity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('sanity')>()),
  useClient: () => client,
  ArrayOfObjectsItem: ({
    member,
    renderItem,
  }: {
    member: ArrayOfObjectsItemMember
    renderItem: (p: unknown) => unknown
  }) => renderItem({value: member.item.value, onOpen: vi.fn()}),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const photo = (id: string) => ({
  _type: 'image',
  asset: {_type: 'reference', _ref: `image-${id.repeat(40)}-600x800-jpg`},
  ...ownCredit,
})
const main = photo('a')
const front = {...photo('b'), alt: 'Fassade', hotspot: {x: 0.5, y: 0.25, width: 0.5, height: 0.1}}
const spot = {
  _id: 'test',
  _type: 'restaurant',
  name: 'Test',
  image: main,
  gallery: [{...front, _key: 'door'}],
}

function NativeUpload() {
  const {onChange} = useFormCallbacks()
  return (
    <button onClick={() => onChange(PatchEvent.from(set(photo('c').asset, ['image', 'asset'])))}>
      Hochladen
    </button>
  )
}

function show(readOnly = false, empty = false) {
  const onChange = vi.fn()
  const onPathFocus = vi.fn()
  const callbacks = {onChange, onPathFocus} as unknown as FormCallbacksValue
  const image = {
    onPathFocus,
    path: ['image'],
    value: main,
    renderDefault: () => <NativeUpload />,
    readOnly,
  } as unknown as ObjectInputProps
  const doc = empty ? {_id: 'test', _type: 'restaurant'} : spot
  const gallery = {
    members: empty
      ? []
      : spot.gallery.map((value, index) => ({key: value._key, index, kind: 'item', item: {value}})),
  } as unknown as ArrayOfObjectsInputProps
  const root = {
    value: doc,
    readOnly,
    onChange,
    renderDefault: () => (
      <>
        <GalleryInput {...gallery} />
        <MainPhotoField {...({inputProps: image} as unknown as FieldProps)}>
          <SpotPhotoInput {...image} />
        </MainPhotoField>
      </>
    ),
  } as unknown as ObjectInputProps
  render(
    <ThemeProvider theme={buildTheme()}>
      <GetFormValueProvider value={doc}>
        <FormValueProvider value={doc}>
          <FormCallbacksProvider {...callbacks}>
            <SpotInput {...root} />
          </FormCallbacksProvider>
        </FormValueProvider>
      </GetFormValueProvider>
    </ThemeProvider>,
  )
  return {onChange, onPathFocus}
}

it('öffnet den Sanity-Bildeditor und tauscht das Hauptbild mit einem Klick', () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    },
  )
  const {onChange, onPathFocus} = show()
  expect(onChange).not.toHaveBeenCalled()
  expect(document.images).toHaveLength(2)
  expect(screen.queryByText('Ausschnitt & Fokus')).toBeNull()
  fireEvent.click(screen.getByText('Hauptbild'))
  fireEvent.click(screen.getByText('Hochladen'))
  expect(onChange.mock.calls.flatMap(([e]) => e.patches ?? [])).toEqual([])
  onChange.mockClear()
  fireEvent.click(screen.getByText('Ausschnitt & Fokus'))
  expect(onPathFocus).toHaveBeenCalledWith(['hotspot'])
  fireEvent.click(screen.getByText('Fertig'))
  fireEvent.click(screen.getByRole('button', {name: /Als Hauptbild wählen.*Fassade/}))
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(onChange).toHaveBeenCalledWith([
    set(front, ['image']),
    set({...main, _key: 'door'}, ['gallery', {_key: 'door'}]),
  ])
})

it('sperrt den Tausch in schreibgeschützten Dokumenten', () => {
  const {onChange} = show(true)
  expect(screen.queryByLabelText('Bilddateien')).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: /Als Hauptbild wählen/}))
  expect(onChange).not.toHaveBeenCalled()
})

it('fügt einen Stapel in Auswahlreihenfolge ein, auch wenn das erste Foto zuletzt ankommt', async () => {
  const {onChange} = show(false, true)
  const files = ['a', 'b', 'b', 'c'].map(
    (name) => new File(['x'], name + '.jpg', {type: 'image/jpeg'}),
  )
  let finish!: (value: unknown) => void
  client.assets.upload.mockImplementation((_type, file) =>
    file.name === 'a.jpg'
      ? new Promise((resolve) => {
          finish = resolve
        })
      : Promise.resolve({_id: photo(file.name[0]).asset._ref}),
  )
  const input = screen.getByLabelText('Bilddateien') as HTMLInputElement
  expect(input.multiple).toBe(true)
  fireEvent.change(input, {target: {files}})
  expect(onChange).not.toHaveBeenCalled()
  finish({_id: main.asset._ref})
  await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
  const [hero, init, append] = onChange.mock.calls[0][0]
  expect(hero).toEqual(set(main, ['image']))
  expect(init.path).toEqual(['gallery'])
  expect(append.items).toEqual(['b', 'c'].map((id) => ({...photo(id), _key: expect.any(String)})))
  expect(append.path).toEqual(['gallery', -1])
  expect(append.items[0]._key).not.toEqual(append.items[1]._key)
})

it('lässt das Hauptbild bei Drag & Drop stehen und wiederholt nur fehlgeschlagene Dateien', async () => {
  const {onChange} = show()
  const files = ['c', 'd'].map((name) => new File(['x'], name + '.jpg', {type: 'image/jpeg'}))
  client.assets.upload
    .mockResolvedValueOnce({_id: photo('c').asset._ref})
    .mockRejectedValueOnce(new Error('Netzwerk'))
    .mockResolvedValueOnce({_id: photo('d').asset._ref})
  fireEvent.drop(screen.getByText('Eigene Fotos auswählen'), {
    dataTransfer: {types: ['Files'], files},
  })
  fireEvent.click(await screen.findByText('Fehlgeschlagene erneut versuchen'))
  await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2))
  expect(client.assets.upload.mock.calls.map((args) => args[1].name)).toEqual([
    'c.jpg',
    'd.jpg',
    'd.jpg',
  ])
  for (const [patches] of onChange.mock.calls) {
    expect(patches.map((p: {path: string[]}) => p.path[0])).toEqual(['gallery', 'gallery'])
    expect(patches[1].items).toHaveLength(1)
  }
})

it('bietet weder freie Links noch das Umschreiben bestehender Quellen an', () => {
  show()
  expect(screen.queryByText('Links')).toBeNull()
  expect(screen.queryByLabelText('Quelle für neue Fotos')).toBeNull()
  expect(screen.queryByLabelText(/für Quelle auswählen/)).toBeNull()
})

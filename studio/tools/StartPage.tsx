import {PhotoUpload, useUploads} from '../components/PhotoUpload'
import {canConfirmOwn, newImages, galleryImage, type NewPhoto} from '../lib/spotPhotos'
import {useCallback, useId, useEffect, useRef, useState} from 'react'
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Container,
  Dialog,
  Flex,
  Heading,
  Spinner,
  Stack,
  Text,
  TextInput,
} from '@sanity/ui'
import {SearchIcon, RestoreIcon} from '@sanity/icons'
import {useClient} from 'sanity'
import {useRouter} from 'sanity/router'
import {
  dashboard,
  DASHBOARD_QUERY,
  baseId,
  labels,
  types,
  type Dashboard,
  type Entry,
} from '../structure/queries'
import {saveSources, saveDrafts, type Picture, type Assignment} from '../lib/photoSources'
import {PhotoPreview} from '../components/PhotoInputs'
import {SourceActions} from '../components/SourceActions'

const config = {apiVersion: '2025-02-19'}
const sections = {
  missing: 'Fotoquellen',
  drafts: 'Entwürfe',
  withoutPhoto: 'Ohne Hauptbild',
  noTips: 'Ohne Tipp',
  issues: 'Prüfen',
  hours: 'Zeiten prüfen',
  paused: 'Vorübergehend zu',
  unassigned: 'Ohne Kategorie',
  all: 'Alle Inhalte',
}
type Section = keyof typeof sections
const keys = Object.keys(sections) as Section[]
const paths = {
  restaurant: 'spots;alle',
  newsArticle: 'magazin',
  mustEat: 'must-eats',
  category: 'kategorien',
  bezirk: 'bezirke',
  staticPage: 'seiten',
}
const matches = (text: string, q: string) =>
  text.toLocaleLowerCase('de').includes(q.trim().toLocaleLowerCase('de'))

export default function StartPage() {
  const client = useClient(config)
  const router = useRouter()
  const [data, setData] = useState<Dashboard>()
  const [error, setError] = useState('')
  const [manual, setActive] = useState<Section>()
  const active =
    manual ?? (data?.missing.length ? 'missing' : data?.drafts.length ? 'drafts' : 'withoutPhoto')
  const [search, searchFor] = useState('')
  const latest = useRef(0)
  const load = useCallback(async () => {
    const request = ++latest.current
    try {
      const rows = await client.fetch<Entry[]>(DASHBOARD_QUERY, {}, {perspective: 'raw'})
      if (request === latest.current) {
        setData(dashboard(rows))
        setError('')
      }
    } catch {
      if (request === latest.current) setError('Die Übersicht konnte nicht aktualisiert werden.')
    }
  }, [client])
  useEffect(() => {
    void load()
    let timer: ReturnType<typeof setTimeout>
    const subscription = client
      .listen('*[_type in $types]', {types}, {includeResult: false, visibility: 'query'})
      .subscribe({
        next: () => {
          clearTimeout(timer)
          timer = setTimeout(load, 900)
        },
        error: () => setError('Automatische Aktualisierung unterbrochen.'),
      })
    return () => {
      clearTimeout(timer)
      subscription.unsubscribe()
    }
  }, [client, load])
  function open(_id: string, _type = 'restaurant') {
    router.navigateIntent('edit', {id: baseId(_id), type: _type})
  }
  function section(k: Section) {
    setActive(k)
    searchFor('')
  }
  return (
    <Container width={3} padding={[2, 4, 5]}>
      <Stack gap={[3, 4, 5]}>
        <Flex align="center" justify="space-between" gap={3} wrap="wrap">
          <Flex gap={3} align="center">
            <img
              src="/static/eat-this-icon.webp"
              alt=""
              width={46}
              height={46}
              style={{borderRadius: 10}}
            />
            <Stack gap={2}>
              <Heading as="h1" size={3}>
                Redaktion
              </Heading>
              <Text size={1} muted>
                {data
                  ? `${data.spots} Spots · ${data.articles} Artikel · ${data.mustEats} Must Eats`
                  : 'Eat This'}
              </Text>
            </Stack>
          </Flex>
          <Flex gap={1} wrap="wrap">
            <Button
              text="Neuer Spot"
              padding={2}
              fontSize={1}
              tone="primary"
              onClick={() => router.navigateIntent('create', {type: 'restaurant'})}
            />
            <Button
              text="Maps-Import"
              padding={2}
              fontSize={1}
              mode="ghost"
              onClick={() => router.navigateUrl({path: '/restaurant-importer'})}
            />
            <Button
              text="Neuer Artikel"
              padding={2}
              fontSize={1}
              mode="ghost"
              onClick={() => router.navigateIntent('create', {type: 'newsArticle'})}
            />
          </Flex>
        </Flex>
        {error && (
          <Card tone="critical" padding={3} radius={2}>
            <Text>{error}</Text>
          </Card>
        )}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <Flex wrap="wrap" gap={1}>
              {keys
                .filter((k) => k !== 'unassigned' || data.unassigned.length || active === k)
                .map((k) => (
                  <Button
                    key={k}
                    padding={2}
                    fontSize={1}
                    mode="ghost"
                    tone={active === k ? 'primary' : 'default'}
                    selected={active === k}
                    aria-pressed={active === k}
                    text={sections[k] + ' · ' + data[k].length}
                    onClick={() => section(k)}
                  />
                ))}
            </Flex>
            <Stack gap={3}>
              <Flex gap={2} align="center" wrap="wrap">
                <Heading as="h2" size={2}>
                  {sections[active]}
                </Heading>
                <div style={{flex: '1 1 147px', maxWidth: 420, marginLeft: 'auto'}}>
                  <TextInput
                    icon={SearchIcon}
                    aria-label="Suche in der Auswahl"
                    placeholder={active === 'missing' ? 'Spot oder Motiv' : 'Einträge suchen'}
                    value={search}
                    onChange={(e) => searchFor(e.currentTarget.value)}
                  />
                </div>
                <Button
                  icon={RestoreIcon}
                  title="Neu laden"
                  aria-label="Neu laden"
                  mode="ghost"
                  onClick={() => void load()}
                />
              </Flex>
              {active === 'missing' ? (
                <Sources
                  onSave={() => setActive('missing')}
                  photos={data.photos}
                  missing={data.missing}
                  search={search}
                  reload={load}
                  open={open}
                />
              ) : (
                <Entries
                  reload={load}
                  key={active}
                  entries={data[active]}
                  search={search}
                  open={open}
                  active={active}
                />
              )}
            </Stack>
            <Flex gap={1} wrap="wrap" align="center">
              {types.map((k) => (
                <Button
                  key={k}
                  mode="bleed"
                  fontSize={1}
                  text={
                    {
                      restaurant: 'Spots',
                      newsArticle: 'Magazin',
                      mustEat: 'Must Eats',
                      category: 'Kategorien',
                      bezirk: 'Bezirke',
                      staticPage: 'Seiten',
                    }[k]
                  }
                  onClick={() => router.navigateUrl({path: '/structure/' + paths[k]})}
                />
              ))}
            </Flex>
          </>
        )}
        {!data && error && <Button text="Erneut versuchen" onClick={() => void load()} />}
      </Stack>
    </Container>
  )
}

function Entries({
  entries,
  search,
  open,
  active,
  reload,
}: {
  reload: () => Promise<void>
  entries: Entry[]
  search: string
  open: (id: string, type: string) => void
  active: Section
}) {
  const [limit, show] = useState(24)
  const [editing, edit] = useState<Entry>()
  const [notice, notify] = useState('')
  const quick = active === 'noTips' || active === 'withoutPhoto'
  const [readyOnly, filterReady] = useState(false)
  const ready = entries.filter((d) => 'ready' in d && d.ready)
  const list = (readyOnly ? ready : entries).filter((d) =>
    matches(d.title + ' ' + labels[d._type] + ' ' + (d.problems ?? []).join(' '), search),
  )
  return (
    <Stack gap={2}>
      {notice && (
        <Card role="status" tone="positive" padding={3} radius={2}>
          <Text size={1}>{notice}</Text>
        </Card>
      )}
      {editing && (
        <QuickEdit
          row={editing}
          tip={active === 'noTips'}
          close={() => edit(undefined)}
          done={() => {
            notify(editing.title + ' als Entwurf gespeichert.')
            edit(undefined)
            void reload()
          }}
        />
      )}
      {active === 'drafts' && (
        <Stack gap={3}>
          <Flex gap={2} wrap="wrap">
            <Button
              mode="ghost"
              selected={!readyOnly}
              fontSize={1}
              text={'Alle Entwürfe · ' + entries.length}
              onClick={() => filterReady(false)}
            />
            <Button
              mode="ghost"
              selected={readyOnly}
              fontSize={1}
              text={'Zur Freigabe · ' + ready.length}
              onClick={() => filterReady(true)}
            />
          </Flex>
          <Text muted size={1}>
            „Zur Freigabe“ zeigt Spots und Artikel ohne offene Hinweise zu Texten oder Fotos. Prüfe
            den Eintrag vor dem Veröffentlichen im Formular.
          </Text>
        </Stack>
      )}
      {active === 'hours' && (
        <Text muted size={1}>
          Bei diesen Spots fehlen Zeitangaben für einzelne Tage. Ein leerer Tag ist kein bestätigter
          Ruhetag.
        </Text>
      )}
      {!list.length && <Text muted>{search ? 'Keine Treffer.' : 'Hier ist alles erledigt.'}</Text>}
      {list.slice(0, limit).map((row) => (
        <Card key={row._id} radius={3} border padding={3}>
          <Flex gap={2} justify="space-between" align="center" wrap="wrap">
            <Card
              as="button"
              type="button"
              onClick={() => open(row._id, row._type)}
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                flex: '1 1 200px',
                minWidth: 0,
                overflowWrap: 'anywhere',
              }}
            >
              <Stack gap={2}>
                <Text weight="semibold">
                  {row.title}
                  {row.order ? ' · ' + row.order : ''}
                </Text>
                <Text muted size={1}>
                  {[labels[row._type], ...(row.problems ?? [])].join(' · ')}
                </Text>
              </Stack>
            </Card>
            {quick &&
            (active === 'noTips' || (!row.gallery?.length && !row.image?._upload && !row.image)) ? (
              <Button
                text={active === 'noTips' ? 'Tipp eintragen' : 'Fotos hinzufügen'}
                mode="ghost"
                tone="primary"
                fontSize={1}
                onClick={() => {
                  notify('')
                  edit(row)
                }}
              />
            ) : (
              <Button
                text="Öffnen"
                mode="bleed"
                fontSize={1}
                onClick={() => open(row._id, row._type)}
              />
            )}
            {row._id.startsWith('drafts.') &&
              ('ready' in row && row.ready ? (
                <Badge tone="positive">Zur Freigabe</Badge>
              ) : (
                <Badge tone="caution">{'isNew' in row && row.isNew ? 'Neu' : 'Entwurf'}</Badge>
              ))}
          </Flex>
        </Card>
      ))}
      {limit < list.length && (
        <Button
          mode="ghost"
          text={`Mehr anzeigen (${list.length - limit})`}
          onClick={() => show(limit + 24)}
        />
      )}
    </Stack>
  )
}

function QuickEdit({
  row,
  tip,
  close,
  done,
}: {
  row: Entry
  tip: boolean
  close: () => void
  done: () => void
}) {
  const client = useClient(config)
  const [de, german] = useState('')
  const [en, english] = useState(row.tipEn ?? '')
  const [images, store] = useState<NewPhoto[]>([])
  const [error, fail] = useState('')
  const [saving, setSaving] = useState(false)
  const batch = useUploads((photos) => {
    const fresh = newImages(row, [...images, ...photos]).map(({asset, _type, ...data}) => ({
      ...data,
      assetId: asset._ref,
    }))
    store(fresh)
    return fresh.length - images.length
  }, saving)
  const busy = saving || !!batch.progress
  const photos = newImages(row, images)
  async function save() {
    const [main, ...gallery] = photos
    if (busy || (!tip && (!main || row.image?._upload || row.gallery?.length))) return
    setSaving(true)
    try {
      const set = tip
        ? {tip: de.trim(), ...(en.trim() ? {tipEn: en.trim()} : {})}
        : {image: main, ...(gallery.length ? {gallery: gallery.map(galleryImage)} : {})}
      await saveDrafts(client, new Map([[row._id, {rev: row._rev, set}]]))
      done()
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.')
      setSaving(false)
    }
  }
  return (
    <Dialog id={useId()} header={row.title} width={1} onClose={busy ? undefined : close}>
      <Card padding={4}>
        <Stack gap={4}>
          {tip ? (
            <>
              <TextInput
                aria-label="Tipp Deutsch"
                placeholder="Tipp auf Deutsch"
                value={de}
                disabled={busy}
                onChange={(e) => german(e.currentTarget.value)}
              />
              <TextInput
                aria-label="Tipp Englisch"
                placeholder="Tipp auf Englisch"
                value={en}
                disabled={busy}
                onChange={(e) => english(e.currentTarget.value)}
              />
            </>
          ) : (
            <PhotoUpload spot={row} batch={batch} readOnly={saving}>
              <Text size={1}>
                Das erste Foto wird Hauptbild. Alle weiteren kommen in die Galerie.
              </Text>
              <Flex gap={2} wrap="wrap">
                {photos.map((photo, i) => (
                  <div key={photo.asset._ref} style={{width: 120}}>
                    <PhotoPreview photo={photo} width={240} />
                    <Button
                      mode="bleed"
                      text="Entfernen"
                      disabled={busy}
                      fontSize={1}
                      onClick={() => store(images.filter((_, j) => i !== j))}
                    />
                  </div>
                ))}
              </Flex>
            </PhotoUpload>
          )}
          {error && (
            <Text size={1} role="alert">
              {error}
            </Text>
          )}
          <Flex gap={2} wrap="wrap">
            <Button
              text="Als Entwurf speichern"
              tone="primary"
              disabled={busy || (tip ? !de.trim() || (!!row.tipEn && !en.trim()) : !photos.length)}
              onClick={save}
            />
            <Button mode="bleed" text="Abbrechen" disabled={busy} onClick={close} />
          </Flex>
        </Stack>
      </Card>
    </Dialog>
  )
}

function Sources({
  photos,
  missing,
  search,
  reload,
  open,
  onSave,
}: {
  onSave: () => void
  photos: Picture[]
  missing: Picture[]
  search: string
  reload: () => Promise<void>
  open: (id: string) => void
}) {
  const client = useClient(config)
  const [onlyMissing, filter] = useState(true)
  const [selection, setSelection] = useState<{query: string; ids: string[]}>({query: '', ids: []})
  const selected = selection.query === search ? selection.ids : []
  function pick(ids: string[]) {
    setSelection({query: search, ids})
  }
  const [limit, show] = useState(24)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const list = (onlyMissing ? missing : photos).filter((p) =>
    matches([p.spot.name, p.photo.alt, p.photo.credit].join(' '), search),
  )
  const visible = list.slice(0, limit)
  const selectable = visible.filter((p) => canConfirmOwn(p.photo))
  const chosen = selectable.filter((p) => selected.includes(p.id))
  const all = selectable.length > 0 && chosen.length === selectable.length
  async function save(changes: Assignment[]) {
    onSave()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await saveSources(client, changes)
      pick([])
      setNotice(
        changes.length === 1
          ? 'Quelle als Entwurf gespeichert.'
          : `${changes.length} Quellen als Entwurf gespeichert.`,
      )
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Stack gap={3}>
      <Flex align="center" gap={3} justify="space-between" wrap="wrap">
        <Flex gap={1}>
          <Button
            mode="ghost"
            fontSize={1}
            selected={onlyMissing}
            text="Quelle prüfen"
            disabled={busy}
            onClick={() => {
              filter(true)
              pick([])
              show(24)
            }}
          />
          <Button
            mode="ghost"
            fontSize={1}
            selected={!onlyMissing}
            text={`Alle Fotos · ${photos.length}`}
            disabled={busy}
            onClick={() => {
              filter(false)
              pick([])
              show(24)
            }}
          />
        </Flex>
        {!!selectable.length && (
          <Flex as="label" gap={2} align="center">
            <Checkbox
              checked={all}
              disabled={busy}
              onChange={() => pick(all ? [] : selectable.map((p) => p.id))}
            />
            <Text size={1}>Alle ohne Quelle ({selectable.length})</Text>
          </Flex>
        )}
      </Flex>
      {!!notice && (
        <Card tone="positive" padding={3} radius={2} role="status">
          <Text size={1}>{notice} Unter „Entwürfe“ prüfen und veröffentlichen.</Text>
        </Card>
      )}
      {!!error && (
        <Card tone="critical" padding={3} radius={2} role="alert">
          <Text size={1}>{error}</Text>
        </Card>
      )}
      {!!chosen.length ? (
        <SourceActions items={chosen} busy={busy} onCancel={() => pick([])} onApply={save} />
      ) : (
        <Text size={1} muted>
          {list.length
            ? 'Eigene Aufnahmen ohne Quelle ankreuzen. Andere Bilder im Spot prüfen oder entfernen.'
            : search
              ? 'Keine passenden Fotos.'
              : 'Alle Fotos haben einen Nachweis.'}
        </Text>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(162px,100%),1fr))',
          gap: 10,
        }}
      >
        {visible.map((p) => {
          const checked = selected.includes(p.id)
          return (
            <Card
              key={p.id}
              tone={checked ? 'primary' : 'default'}
              border
              radius={3}
              padding={2}
              style={{
                maxWidth: 340,
                display: 'flex',
                flexDirection: 'column',
                overflowWrap: 'anywhere',
                boxShadow: checked ? 'inset 0 0 0 2px var(--card-fg-color)' : undefined,
              }}
            >
              <Stack gap={2} style={{height: '100%'}}>
                <label style={{display: 'block', position: 'relative', cursor: 'pointer', flex: 1}}>
                  <Stack gap={3}>
                    <PhotoPreview photo={p.photo} width={420} />
                    <Card
                      padding={2}
                      radius={2}
                      style={{position: 'absolute', top: 5, left: 5, display: 'flex'}}
                    >
                      <Checkbox
                        aria-label={p.spot.name + ' · ' + p.label}
                        disabled={busy || !canConfirmOwn(p.photo)}
                        checked={checked}
                        onChange={() => {
                          setNotice('')
                          pick([
                            ...chosen.filter((x) => x.id !== p.id).map((x) => x.id),
                            ...(!checked ? [p.id] : []),
                          ])
                        }}
                      />
                    </Card>
                    <Text size={1} weight="semibold">
                      {p.spot.name}
                    </Text>
                    <Text size={1} muted>
                      {p.label} · {p.photo.credit || 'Quelle fehlt'}
                      {p.photo.credit && !p.photo.creditUrl ? ' · Link fehlt' : ''}
                    </Text>
                  </Stack>
                </label>
                <Button text="Spot öffnen" fontSize={1} mode="bleed" onClick={() => open(p.doc)} />
              </Stack>
            </Card>
          )
        })}
      </div>
      {limit < list.length && (
        <Button mode="ghost" text="Weitere Fotos" onClick={() => show(limit + 24)} />
      )}
    </Stack>
  )
}

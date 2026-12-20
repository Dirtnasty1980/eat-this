import {PinIcon} from '@sanity/icons'
import {CategoryCheckboxInput} from '../components/CategoryCheckboxInput'
import {BezirkDropdownInput, StatusInput} from '../components/SpotFields'
import {GalleryInput, MainPhotoField, SpotInput, SpotPhotoInput} from '../components/PhotoInputs'
import {OpeningHoursInput} from '../components/OpeningHoursInput'
import {validateSpecialHours} from '../../nextjs/lib/map/specialHoursValidation'

import {validatePhotos} from '../lib/photoSources'

const photoOptions = {
  sources: [],
  hotspot: {
    previews: [
      {title: 'Map-Liste', aspectRatio: 20 / 11},
      {title: 'Querformat', aspectRatio: 4 / 3},
      {title: 'Quadrat', aspectRatio: 1},
      {title: 'Hochformat', aspectRatio: 3 / 4},
    ],
  },
}

const photoFields = [
  {name: 'googleImport', type: 'string', hidden: true, readOnly: true},
  {name: 'credit', readOnly: true, title: 'Copyright', type: 'string'},
  {name: 'creditUrl', readOnly: true, title: 'Link zur Quelle', type: 'url'},
  {name: 'alt', title: 'Was ist zu sehen?', type: 'string', description: 'Optionaler Alternativtext für Screenreader.'},
]

const slugify = (input) =>
  input
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/['’]/g, '')
    // Übrige Akzente (é, á, ì, ō, č …) auf ASCII zurückführen, statt sie im
    // [^a-z0-9]-Schritt zu verlieren.
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export default {
  name: 'restaurant',
  title: 'Spot',
  type: 'document',
  icon: PinIcon,
  components: {input: SpotInput},
  validation: (Rule) => Rule.custom((doc, context) =>
    doc ? validatePhotos(doc, context.getClient({apiVersion: '2025-02-19'})) : true),
  groups: [
    {name: 'spot', title: 'Spot', default: true},
    {name: 'texte', title: 'Texte'},
    {name: 'infos', title: 'Infos'},
    {name: 'seo', title: 'SEO & Technik'},
  ],
  fieldsets: [
    {name: 'status', title: 'Status'},
    {name: 'kurz', title: 'Kurzbeschreibung', description: 'Für Vorschauen und Google. Höchstens 160 Zeichen.', options: {columns: 2}},
    {name: 'lang', title: 'Beschreibung', description: 'Der Text auf der Spot-Seite, Absätze durch eine Leerzeile getrennt. Höchstens 2000 Zeichen.', options: {columns: 2}},
    {name: 'tipp', title: 'Insider-Tipp', description: 'Ein Satz fürs Popup auf der Map.', options: {columns: 2}},
    {
      name: 'mustEatTipp',
      title: 'Bestellhinweis für Must Eats',
      description: 'Optionaler öffentlicher Satz für die offene Must-Eat-Karte in der Übersicht.',
      options: {columns: 2},
    },
    {name: 'links', title: 'Links', options: {columns: 2}},
    {name: 'ort', title: 'Position auf der Map', options: {collapsible: true, collapsed: true, columns: 2}},
  ],
  fields: [
    // ── Spot ───────────────────────────────────────────────────────────────
    {
      name: 'name',
      title: 'Name',
      type: 'string',
      group: 'spot',
      validation: (Rule) => Rule.required(),
    },
    {
      name: 'image',
      title: 'Hauptbild',
      type: 'image',
      group: 'spot',
      options: photoOptions,
      components: {field: MainPhotoField, input: SpotPhotoInput},
      fields: photoFields,
    },
    {
      name: 'gallery',
      title: 'Fotos',
      type: 'array',
      group: 'spot',
      components: {input: GalleryInput},
      of: [
        {
          type: 'image',
          options: photoOptions,
          components: {input: SpotPhotoInput},
          fields: photoFields,
          preview: {select: {media: 'asset', title: 'alt', subtitle: 'credit'}},
        },
      ],
    },
    {
      name: 'slug',
      title: 'Adresse der Seite',
      type: 'slug',
      group: 'spot',
      description: 'eatthisdot.com/restaurant/… Wird aus dem Namen erzeugt. Nach dem Livegang nicht mehr ändern.',
      options: {source: 'name', maxLength: 96, slugify},
      validation: (Rule) => Rule.required(),
    },
    {
      name: 'isOpen',
      title: 'Betrieb',
      components: {input: StatusInput},
      type: 'boolean',
      group: 'spot',
      fieldset: 'status',
      initialValue: true,
      description: 'Vorübergehend geschlossene Spots bleiben über die Detailseite erreichbar. Dauerhaft geschlossene Spots werden aus dem Katalog genommen.',
      validation: (Rule) =>
        Rule.custom(async (value, {document, getClient}) => {
          if (value !== false || !document?._id) return true
          const id = document._id.replace(/^drafts\./, '')
          const client = getClient({apiVersion: '2024-01-01'}).withConfig({useCdn: false})
          const {hasCards, archive, packSlugs} = await client.fetch(
            `{
              "hasCards": count(*[_type == "mustEat" && restaurantRef._ref == $id]) > 0,
              "archive": *[_id == $id && isOpen == false && defined(mustEatsRetiredAt)][0]{
                "cutoff": mustEatsRetiredAt, "slugs": mustEatsRetiredPackSlugs
              },
              "packSlugs": *[_type == "category" && _id in $categoryIds && defined(slug.current)].slug.current
            }`,
            {id, categoryIds: (document.categories ?? []).flatMap((category) => category?._ref || [])},
            {perspective: 'published'},
          )
          if (!hasCards && !archive) return true
          const cutoff = Date.parse(document.mustEatsRetiredAt)
          if (!Number.isFinite(cutoff) || cutoff > Date.now()) {
            return 'Gib für das Ende der Freischaltungen einen Zeitpunkt bis jetzt an.'
          }
          const savedSlugs = new Set(document.mustEatsRetiredPackSlugs ?? [])
          const expectedSlugs = new Set(archive ? archive.slugs ?? [] : packSlugs)
          const sameSlugs = savedSlugs.size === expectedSlugs.size &&
            [...expectedSlugs].every((slug) => savedSlugs.has(slug))
          if (archive && (cutoff !== Date.parse(archive.cutoff) || !sameSlugs)) {
            return 'Zeitpunkt und Kategorie-Slugs eines veröffentlichten Must-Eat-Archivs sind festgeschrieben.'
          }
          return sameSlugs || 'Übertrage die aktuellen Kategorie-Slugs in das Must-Eat-Archiv.'
        }),
    },
    {
      name: 'mustEatsRetiredAt',
      title: 'Freischaltungen beendet am',
      type: 'datetime',
      group: 'spot',
      fieldset: 'status',
      description: 'Bei dauerhafter Schließung bleiben Must-Eat-Karten für Konten sichtbar, die sie vor diesem Zeitpunkt gesammelt haben.',
      hidden: ({document}) => document?.isOpen !== false,
    },
    {
      name: 'mustEatsRetiredPackSlugs',
      title: 'Kategorien bei Ende der Freischaltungen',
      type: 'array',
      of: [{type: 'string'}],
      group: 'spot',
      fieldset: 'status',
      description: 'Die Slugs der zu diesem Zeitpunkt zugehörigen Booster Packs. Frühere Käufer behalten damit ihre Karte, auch wenn sich die Kategorien später ändern.',
      hidden: ({document}) => !document?.mustEatsRetiredAt,
      validation: (Rule) => Rule.unique(),
    },
    {
      name: 'isClosed',
      title: 'Vorübergehend zu',
      hidden: true,
      type: 'boolean',
      group: 'spot',
      fieldset: 'status',
      initialValue: false,
    },
    {
      name: 'bezirkRef',
      title: 'Bezirk',
      type: 'reference',
      group: 'spot',
      to: [{type: 'bezirk'}],
      components: {input: BezirkDropdownInput},
    },
    {
      name: 'district',
      title: 'Kiez-Angabe',
      type: 'string',
      group: 'spot',
      description: 'Wird aus dem Bezirk übernommen. Nur bei einem abweichenden Kiez ändern.',
    },
    {
      name: 'categories',
      title: 'Kategorien',
      type: 'array',
      group: 'spot',
      of: [{type: 'reference', to: [{type: 'category'}]}],
      components: {input: CategoryCheckboxInput},
    },
    {
      name: 'cuisineType',
      title: 'Küche',
      type: 'string',
      group: 'spot',
      description: 'Englisch, wie bei den anderen Spots: Italian, Japanese / Ramen, Bakery, Café …',
    },
    {
      name: 'tags',
      title: 'Gerichte & Eigenschaften',
      type: 'array',
      group: 'spot',
      of: [{type: 'string'}],
      options: {
        layout: 'grid',
        list: [
          {title: 'Pizza', value: 'pizza'},
          {title: 'Burger', value: 'burger'},
          {title: 'Döner / Kebab', value: 'döner'},
          {title: 'Pasta', value: 'pasta'},
          {title: 'Ramen', value: 'ramen'},
          {title: 'Sushi', value: 'sushi'},
          {title: 'Frühstück / Brunch', value: 'frühstück'},
          {title: 'Kaffee / Specialty Coffee', value: 'kaffee'},
          {title: 'Natural Wine', value: 'natural wine'},
          {title: 'Cocktails / Bar', value: 'bar'},
          {title: 'Dessert / Eis', value: 'dessert'},
          {title: 'Vegan', value: 'vegan'},
          {title: 'Vegetarisch', value: 'vegetarisch'},
          {title: 'Date-Spot', value: 'date-spot'},
          {title: 'Günstig / Casual', value: 'casual'},
          {title: 'Fine Dining', value: 'fine dining'},
        ],
      },
      description: 'Zum Anhaken. Für Suche und Remy, am stärksten gewichtet, wenn jemand nach einem Gericht fragt.',
    },
    {
      name: 'featured',
      title: 'Vorne zeigen',
      type: 'boolean',
      group: 'spot',
      initialValue: false,
      description: 'Steht auf den Bezirks- und Kategorie-Übersichten unter den ersten Beispielen und zählt bei Remy mehr.',
    },

    // ── Texte ──────────────────────────────────────────────────────────────
    {
      name: 'shortDescription',
      title: 'Deutsch',
      type: 'text',
      rows: 3,
      group: 'texte',
      fieldset: 'kurz',
      validation: (Rule) => Rule.max(160),
    },
    {
      name: 'shortDescriptionEn',
      title: 'Englisch (leer = Deutsch)',
      type: 'text',
      rows: 3,
      group: 'texte',
      fieldset: 'kurz',
      validation: (Rule) => Rule.max(160),
    },
    {
      name: 'description',
      title: 'Deutsch',
      type: 'text',
      rows: 10,
      group: 'texte',
      fieldset: 'lang',
      validation: (Rule) => Rule.max(2000),
    },
    {
      name: 'descriptionEn',
      title: 'Englisch (leer = Deutsch)',
      type: 'text',
      rows: 10,
      group: 'texte',
      fieldset: 'lang',
      validation: (Rule) => Rule.max(2000),
    },
    {
      name: 'revised',
      title: 'Text inhaltlich überarbeitet am',
      description:
        'Nur setzen, wenn sich die Beschreibung spürbar geändert hat: neue Fakten, neue Gerichte, neue Abschnitte. Google bekommt dieses Datum als „zuletzt geändert“. Leer gilt das Datum der Seitenvorlage.',
      type: 'date',
      group: 'texte',
      fieldset: 'lang',
      options: {dateFormat: 'DD.MM.YYYY'},
    },
    {
      name: 'tip',
      title: 'Deutsch',
      type: 'string',
      group: 'texte',
      fieldset: 'tipp',
    },
    {
      name: 'tipEn',
      title: 'Englisch (leer = Deutsch)',
      type: 'string',
      group: 'texte',
      fieldset: 'tipp',
    },

    {
      name: 'mustEatOrderTip',
      title: 'Deutsch',
      type: 'string',
      group: 'texte',
      fieldset: 'mustEatTipp',
      validation: (Rule) => Rule.max(160),
    },
    {
      name: 'mustEatOrderTipEn',
      title: 'Englisch',
      type: 'string',
      group: 'texte',
      fieldset: 'mustEatTipp',
      validation: (Rule) => Rule.max(160),
    },

    // ── Infos ──────────────────────────────────────────────────────────────
    {
      name: 'address',
      title: 'Adresse',
      type: 'string',
      group: 'infos',
    },
    {
      name: 'openingHours',
      title: 'Öffnungszeiten',
      type: 'array',
      group: 'infos',
      description: 'Schalter aus = Ruhetag. Ohne Uhrzeit fehlt der Tag auf der Website. Nach Mitternacht einfach weiter: 18:00 bis 02:00.',
      components: {input: OpeningHoursInput},
      of: [
        {
          type: 'object',
          name: 'daySlot',
          fields: [
            {name: 'days', title: 'Tage', type: 'string', description: 'z. B. „Mon–Fri“ oder „Sat“'},
            {name: 'hours', title: 'Zeiten', type: 'string', description: 'z. B. „12:00–22:00“ oder „closed“'},
          ],
          preview: {select: {title: 'days', subtitle: 'hours'}},
        },
      ],
    },
    {
      name: 'specialOpeningHours',
      title: 'Sonderöffnungszeiten und Betriebsferien',
      type: 'array',
      group: 'infos',
      description: 'Ersetzt den Wochenplan für die angegebenen Berliner Kalendertage. Danach gilt wieder der Wochenplan.',
      validation: (Rule) => Rule.custom(validateSpecialHours),
      of: [
        {
          name: 'specialDay',
          title: 'Ausnahme',
          type: 'object',
          fields: [
            {name: 'from', title: 'Datum oder erster Tag', type: 'date', validation: (Rule) => Rule.required()},
            {name: 'through', title: 'Letzter Tag einschließlich', type: 'date', description: 'Bei einem einzelnen Tag leer lassen.'},
            {
              name: 'hours',
              title: 'Zeiten',
              type: 'string',
              description: 'Für eine Schließung „closed“ eintragen. Mehrere Zeitfenster mit Komma trennen, z. B. 12:00–15:00, 18:00–01:00.',
              validation: (Rule) => Rule.required(),
            },
          ],
          preview: {
            select: {from: 'from', through: 'through', hours: 'hours'},
            prepare({from, through, hours}) {
              return {
                title: through && from ? `${from} bis ${through}` : from || 'Datum fehlt',
                subtitle: hours === 'closed' ? 'Geschlossen' : hours,
              }
            },
          },
        },
      ],
    },
    {
      name: 'priceRange',
      title: 'Preisspanne pro Person',
      type: 'object',
      group: 'infos',
      description: 'Wird als „10–20 €“ angezeigt. Ohne Höchstwert steht „ab …“ da.',
      options: {columns: 3},
      fields: [
        {name: 'min', title: 'Von', type: 'number'},
        {name: 'max', title: 'Bis', type: 'number'},
        {
          name: 'currency',
          title: 'Währung',
          type: 'string',
          initialValue: 'EUR',
          options: {list: ['EUR', 'USD', 'GBP', 'CHF'].map((code) => ({title: code, value: code}))},
        },
      ],
    },
    {
      name: 'phone',
      title: 'Telefon',
      type: 'string',
      group: 'infos',
      fieldset: 'links',
      description: 'International, z. B. +49 30 12345678',
    },
    {
      name: 'instagramHandle',
      title: 'Instagram',
      type: 'string',
      group: 'infos',
      fieldset: 'links',
      description: 'Nur der Name ohne @, z. B. buba.berlin',
    },
    {
      name: 'website',
      title: 'Website',
      type: 'url',
      group: 'infos',
      fieldset: 'links',
    },
    {
      name: 'menuUrl',
      title: 'Speisekarte',
      type: 'url',
      group: 'infos',
      fieldset: 'links',
    },
    {
      name: 'reservationUrl',
      title: 'Reservierung',
      type: 'url',
      group: 'infos',
      fieldset: 'links',
      description: 'Resy, OpenTable, eigene Seite …',
    },

    // ── SEO & Technik ──────────────────────────────────────────────────────
    {
      name: 'seo',
      title: 'Google',
      type: 'object',
      group: 'seo',
      description: 'Alles optional. Leer = Name und Kurzbeschreibung werden genutzt.',
      options: {columns: 2},
      fields: [
        {
          name: 'preferSearchTitleDe',
          title: 'Deutschen Titel auch bei vorhandener Speisekarte für Google nutzen',
          type: 'boolean',
        },
        {
          name: 'metaTitle',
          title: 'Titel Deutsch',
          type: 'string',
          validation: (Rule) => Rule.max(60),
        },
        {
          name: 'metaTitleEn',
          title: 'Titel Englisch',
          type: 'string',
          validation: (Rule) => Rule.max(60),
        },
        {
          name: 'metaDescription',
          title: 'Beschreibung Deutsch',
          type: 'text',
          rows: 2,
          validation: (Rule) => Rule.max(160),
        },
        {
          name: 'metaDescriptionEn',
          title: 'Beschreibung Englisch',
          type: 'text',
          rows: 2,
          validation: (Rule) => Rule.max(160),
        },
        {
          name: 'noIndex',
          title: 'Vor Google verstecken',
          type: 'boolean',
          initialValue: false,
        },
      ],
    },
    {
      name: 'lat',
      title: 'Breitengrad',
      type: 'number',
      group: 'seo',
      fieldset: 'ort',
      validation: (Rule) => Rule.required(),
    },
    {
      name: 'lng',
      title: 'Längengrad',
      type: 'number',
      group: 'seo',
      fieldset: 'ort',
      validation: (Rule) => Rule.required(),
    },
    {
      name: 'mapsUrl',
      title: 'Google-Maps-Link',
      type: 'url',
      group: 'seo',
    },
    {
      name: 'googlePlaceId',
      title: 'Google Place ID',
      type: 'string',
      group: 'seo',
      readOnly: true,
      description: 'Setzt der Import. Erkennt doppelte Spots.',
    },
  ],
  orderings: [
    {title: 'Name A–Z', name: 'nameAsc', by: [{field: 'name', direction: 'asc'}]},
    {title: 'Zuletzt bearbeitet', name: 'updatedDesc', by: [{field: '_updatedAt', direction: 'desc'}]},
  ],
  preview: {
    select: {
      title: 'name',
      bezirk: 'bezirkRef.name',
      district: 'district',
      cuisine: 'cuisineType',
      media: 'image',
      isOpen: 'isOpen',
      isClosed: 'isClosed',
    },
    prepare({title, bezirk, district, cuisine, media, isOpen, isClosed}) {
      const status = isOpen === false ? 'Geschlossen' : isClosed ? 'Vorübergehend zu' : null
      const place = bezirk || district
      return {
        title: title || 'Neuer Spot',
        subtitle: [status, place, cuisine].filter(Boolean).join(' · '),
        media: media || PinIcon,
      }
    },
  },
}

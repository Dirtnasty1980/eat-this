import {StarIcon} from '@sanity/icons'
import {MustEatCardInput} from '../components/MustEatCardInput'

// Nur die öffentliche Hülle der Karte: Gericht und Bild liegen privat in
// Firestore (Basiskarte oder durch cardVersion gewählte Fassung) und Storage. Gepflegt
// werden sie im Formular darunter (MustEatCardInput), über die App.
export default {
  name: 'mustEat',
  title: 'Must Eat',
  type: 'document',
  icon: StarIcon,
  components: {input: MustEatCardInput},
  // Neue Karte bekommt die nächste freie Nummer.
  initialValue: async (_params, {getClient}) => {
    const highest = await getClient({apiVersion: '2024-01-01'}).fetch('math::max(*[_type == "mustEat" && !(_id in path("versions.**"))].order)', {}, {perspective: 'raw'})
    return {order: (highest ?? 0) + 1, revealedForAnon: false}
  },
  fields: [
    {name: 'cardVersion', type: 'string', hidden: true, readOnly: true},
    {
      name: 'restaurantRef',
      title: 'Spot',
      type: 'reference',
      to: [{type: 'restaurant'}],
      validation: (Rule) => Rule.required(),
    },
    {
      name: 'order',
      title: 'Kartennummer',
      validation: (Rule) => Rule.required().integer().positive().custom(async (number, {document, getClient}) => {
        if (!number || !document?._id) return true
        const id = document._id.replace(/^drafts\./, '')
        const duplicate = await getClient({apiVersion: '2025-02-19'}).fetch(
          'count(*[_type=="mustEat" && order==$number && !(_id in $ids) && !(_id in path("versions.**"))])',
          {number, ids: [id, 'drafts.' + id]}, {perspective: 'raw'})
        return duplicate ? 'Diese Kartennummer ist schon vergeben.' : true
      }),
      type: 'number',
      description: 'Steht auf der Karte und bestimmt die Reihenfolge im Stapel.',
    },
    {
      name: 'revealedForAnon',
      title: 'Ohne Konto offen',
      type: 'boolean',
      initialValue: false,
      description:
        'Das Schaufenster: rund 10 Karten liegen ohne Konto offen, damit zu sehen ist, was eine Karte ist. Höchstens eine pro Spot — die zweite bleibt verdeckt, sonst gibt es dort nichts mehr zu holen.',
    },
  ],
  orderings: [{title: 'Kartennummer', name: 'orderAsc', by: [{field: 'order', direction: 'asc'}]}],
  preview: {
    select: {
      restaurant: 'restaurantRef.name',
      order: 'order',
      media: 'restaurantRef.image',
      open: 'revealedForAnon',
    },
    prepare({restaurant, order, media, open}) {
      return {
        title: restaurant || 'Must Eat ohne Spot',
        subtitle: [typeof order === 'number' ? `Karte ${order}` : null, open ? 'ohne Konto offen' : null]
          .filter(Boolean)
          .join(' · '),
        media: media || StarIcon,
      }
    },
  },
}

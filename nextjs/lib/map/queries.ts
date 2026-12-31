import {
  groqImageUrl,
  publishableRestaurantImageUrl,
  restaurantPhotoCredit,
  restaurantPhotoCreditUrl,
} from '@/lib/sanity-image-presets';
import { liveRestaurant } from '../sanity-filters';
import { articlesAboutRestaurant, specialHoursProjection } from '../queries';
// Category projection — only resolves reference entries. See lib/queries.ts.
const CATEGORY_PROJECTION = `categories[defined(@->_id)]->{
  "slug": slug.current,
  name,
  nameEn
}`;

// Map list/marker payload — deliberately WITHOUT the detail-only fields (phone,
// website, menuUrl, reservationUrl, mapsUrl, instagramHandle, description,
// photoCredit*). Those are fetched on demand when the detail sheet opens
// (restaurantMapDetailQuery / /api/restaurant-detail), which keeps the map
// payload small (description is the bulk). `openingHours` MUST stay — the list
// + marker render the open-now badge. `address` stays too: the search finds a
// spot by its street (spotSearch); without it "kastanienallee" finds nothing.
// ~9 KB raw for the whole catalogue; it is public anyway, and no spot is
// locked. Public descriptions feed the search too. cached-sanity compacts them
// into unique words before sending the map payload; detail text still loads on
// demand.
export const mapRestaurantsQuery = `
  *[_type == "restaurant" && ${liveRestaurant()}] {
    _id,
    _createdAt,
    name,
    "slug": slug.current,
    district,
    "bezirk": bezirkRef->{ name, "slug": slug.current },
    address,
    "hasVisitLinks": defined(menuUrl) || defined(reservationUrl),
    "hasContact": defined(phone) || defined(website) || defined(instagramHandle),
    "hasGallery": defined(gallery[defined(asset) && defined(credit) && defined(creditUrl)][0]),
    tip, tipEn,
    "searchText": array::join(array::compact([
      shortDescription, shortDescriptionEn, description, descriptionEn, tip, tipEn
    ]), " "),
    ${CATEGORY_PROJECTION},
    cuisineType,
    priceRange,
    lat,
    lng,
    openingHours[] { days, hours },
    ${specialHoursProjection},
    "photo": ${publishableRestaurantImageUrl('image', 'mapCard')},
    "mustEatCount": count(*[_type == "mustEat" && restaurantRef._ref == ^._id])
  }
`;

// On-demand detail fields for the map detail sheet — fetched by slug when a
// spot is opened. Mirrors the fields RestaurantDetail renders below the hero.
// katalog-ausnahme: Nachlade-Abfrage für das geöffnete Detail-Sheet, per Slug.
// Wer hier ankommt, hat auf einen Pin geklickt — und die Pin-Liste darüber
// (mapRestaurantsQuery) filtert bereits. Ein zweiter Filter könnte das Sheet
// nur leer laufen lassen, wenn ein Spot zwischen Liste und Klick zumacht.
export const restaurantMapDetailQuery = `
  *[_type == "restaurant" && slug.current == $slug][0] {
    address,
    phone,
    mapsUrl,
    website,
    menuUrl,
    instagramHandle,
    reservationUrl,
    tip,
    tipEn,
    description,
    descriptionEn,
    shortDescription,
    shortDescriptionEn,
    "photo": ${publishableRestaurantImageUrl('image', 'sheetHero')},
    "photoCredit": ${restaurantPhotoCredit('image')},
    "photoCreditUrl": ${restaurantPhotoCreditUrl('image')},
    "gallery": gallery[]{
      _key,
      "thumb": ${groqImageUrl('@', 'galleryThumb')},
      "full": ${groqImageUrl('@', 'detailHero')},
      alt,
      credit,
      creditUrl
    },
    ${articlesAboutRestaurant}
  }
`;

const mustEatProjection = (district = 'district') => `
  _id,
  cardVersion,
  order,
  "restaurant": restaurantRef-> {
    _id,
    name,
    "slug": slug.current,
    lat,
    lng,
    ${district},
    address,
    "photo": ${publishableRestaurantImageUrl('image', 'mapCard')}
  }
`;

// Aktive Karten bilden den Stapel für Map, Freischaltungen und Packs.
export const mapMustEatsQuery = `
  *[_type == "mustEat" && ${liveRestaurant('restaurantRef->')}] | order(order asc, _id asc) {
    ${mustEatProjection()},
    revealedForAnon,
    "orderTip": restaurantRef->mustEatOrderTip,
    "orderTipEn": restaurantRef->mustEatOrderTipEn,
    "previewCategory": *[_type == "category" && packPreview._ref == ^._id][0].slug.current
  }
`;

// Archivkarten werden für das Album über bereits erworbene Freischaltungen ausgewählt.
export const archivedMustEatsQuery = `
  *[_type == "mustEat" && restaurantRef->isOpen == false
    && dateTime(_createdAt) < dateTime(restaurantRef->mustEatsRetiredAt)] {
    ${mustEatProjection('"district": coalesce(bezirkRef->name, district)')},
    "retiredAt": restaurantRef->mustEatsRetiredAt,
    "categorySlugs": restaurantRef->mustEatsRetiredPackSlugs
  }
`;

export const grantableMustEatIdsQuery = `
  *[_type == "mustEat" && ${liveRestaurant('restaurantRef->')}]._id
`;

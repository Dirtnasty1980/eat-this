import type { MapMustEat, MapRestaurant } from '@/lib/types';
import type { InitialMapData } from './server-initial-map-data';

type CardSpot = MapMustEat['restaurant'];
type DocumentSpot = Omit<MapRestaurant, 'searchText'> & { searchText?: string | number[] };
type DocumentCard = Omit<MapMustEat, 'restaurant'> & { restaurant: CardSpot | number };

type SpotField = keyof DocumentSpot;
interface SpotColumns {
  fields: SpotField[];
  values: DocumentSpot[SpotField][][];
}

function compactSpots(rows: DocumentSpot[]): SpotColumns | DocumentSpot[] {
  if (!rows.length) return rows;
  const fields = Object.keys(rows[0]) as SpotField[];
  // A common Sanity projection has the same fields on every row. Preserve
  // heterogeneous and optional-field records without padding or coercing them.
  if (!rows.every(row => Object.keys(row).length === fields.length &&
      fields.every(field => Object.hasOwn(row, field) && row[field] !== undefined))) return rows;
  return { fields, values: fields.map(field => rows.map(row => row[field])) };
}

function readSpotRows(spots: SpotColumns | DocumentSpot[]): DocumentSpot[] {
  if (Array.isArray(spots)) return spots;
  const { fields, values } = spots;
  return values[0].map((_, row) =>
    Object.fromEntries(fields.map((field, column) => [field, values[column][row]])) as DocumentSpot);
}

export interface MapDocumentData extends Omit<InitialMapData, 'restaurants' | 'mustEats'> {
  terms: string[];
  restaurants: SpotColumns | DocumentSpot[];
  mustEats: DocumentCard[];
}

function cardSpot({ _id, name, slug, lat, lng, district, address, photo }: MapRestaurant): CardSpot {
  return { _id, name, slug, lat, lng, district, address, photo };
}

/** The map document contains the already-authorized public view. Preserve separate
 * card metadata when its spot is archived or differs from the list projection. */
export function packMapDocument(data: InitialMapData): MapDocumentData {
  const spotIndex = new Map(data.restaurants.map((r, i) => [r._id, i]));
  const terms: string[] = [];
  const indices = new Map<string, number>();
  const restaurants = data.restaurants.map(spot => {
    if (!spot.searchText?.includes(' | ')) return spot;
    const searchText = spot.searchText.split(' | ').map(term => {
      const known = indices.get(term);
      if (known !== undefined) return known;
      const index = terms.push(term) - 1;
      indices.set(term, index);
      return index;
    });
    return { ...spot, searchText };
  });
  const mustEats = data.mustEats.map(card => {
    const index = spotIndex.get(card.restaurant._id);
    if (index === undefined) return card;
    const projection = cardSpot(data.restaurants[index]);
    const keys = Object.keys(projection) as (keyof CardSpot)[];
    if (Object.keys(card.restaurant).length !== keys.length ||
        !keys.every(key => Object.hasOwn(card.restaurant, key) && card.restaurant[key] === projection[key])) return card;
    return { ...card, restaurant: index };
  });
  return { ...data, restaurants: compactSpots(restaurants), mustEats, terms };
}

export function unpackMapDocument({ terms, restaurants: rows, mustEats, ...rest }: MapDocumentData): InitialMapData {
  const restaurants = readSpotRows(rows).map((row): MapRestaurant => {
    const { searchText, ...spot } = row;
    if (!Object.hasOwn(row, 'searchText')) return spot;
    return { ...spot, searchText: Array.isArray(searchText) ? searchText.map(i => terms[i]).join(' | ') : searchText };
  });
  return {
    ...rest, restaurants,
    mustEats: mustEats.map(card => ({
      ...card,
      restaurant: typeof card.restaurant === 'number' ? cardSpot(restaurants[card.restaurant]) : card.restaurant,
    })),
  };
}

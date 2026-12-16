import type { MapMustEat, MapRestaurant } from '@/lib/types';
import type { InitialMapData } from './server-initial-map-data';

type CardSpot = MapMustEat['restaurant'];
type DocumentSpot = Omit<MapRestaurant, 'searchText'> & { searchText?: string | number[] };
type DocumentCard = Omit<MapMustEat, 'restaurant'> & { restaurant: CardSpot | number };

type SpotField = keyof DocumentSpot;
type SpotValue = DocumentSpot[SpotField];
type SpotColumn = SpotValue[] | { items: SpotValue[]; indices: number[] };

function compactColumn(rows: DocumentSpot[], field: SpotField): SpotColumn {
  const values = rows.map(row => row[field]);
  if (!['bezirk', 'categories', 'priceRange', 'district', 'cuisineType'].includes(field)) return values;

  // Send repeated public metadata once. Keep high-cardinality columns as-is.
  const positions = new Map<string, number>();
  const items: SpotValue[] = [];
  const indices = values.map(value => {
    const key = JSON.stringify(value);
    const index = positions.get(key);
    if (index !== undefined) return index;
    positions.set(key, items.length);
    return items.push(value) - 1;
  });
  return items.length * 2 < values.length ? { items, indices } : values;
}

interface SpotColumns {
  fields: SpotField[];
  values: SpotColumn[];
  calendars: [row: number, hours: DocumentSpot['specialOpeningHours']][];
}

function compactSpots(rows: DocumentSpot[]): SpotColumns | DocumentSpot[] {
  if (!rows.length) return rows;
  // Sanity omits the calendar on ordinary weeks. Send it only for affected
  // rows so the rest of the catalogue still shares one set of field names.
  const fields = Object.keys(rows[0]).filter(key => key !== 'specialOpeningHours') as SpotField[];
  const calendars: SpotColumns['calendars'] = [];
  for (const [index, row] of rows.entries()) {
    const hasCalendar = Object.hasOwn(row, 'specialOpeningHours');
    if (hasCalendar) calendars.push([index, row.specialOpeningHours]);
    const count = Object.keys(row).length - Number(hasCalendar);
    if (count !== fields.length || fields.some(key => !Object.hasOwn(row, key) || row[key] === undefined)) {
      return rows;
    }
  }
  return { fields, values: fields.map(field => compactColumn(rows, field)), calendars };
}

function readSpotRows(spots: SpotColumns | DocumentSpot[]): DocumentSpot[] {
  if (Array.isArray(spots)) return spots;
  const { fields, values, calendars } = spots;
  const columns = values.map(column => Array.isArray(column)
    ? column : column.indices.map(index => column.items[index]));
  const rows = columns[0].map((_, row) =>
    Object.fromEntries(fields.map((field, column) => [field, columns[column][row]])) as DocumentSpot);
  for (const [index, hours] of calendars) rows[index].specialOpeningHours = hours;
  return rows;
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

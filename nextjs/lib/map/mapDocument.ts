import type { MapMustEat, MapRestaurant } from '@/lib/types';
import type { InitialMapData } from './server-initial-map-data';

type CardSpot = MapMustEat['restaurant'];
type DocumentCard = Omit<MapMustEat, 'restaurant'> & { restaurant: CardSpot | number };

type SpotField = keyof MapRestaurant;
type SpotValue = MapRestaurant[SpotField];
type SpotColumn = SpotValue[] | { items: SpotValue[]; indices: number[] };

function compactColumn(rows: MapRestaurant[], field: SpotField): SpotColumn {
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
  calendars: [row: number, hours: MapRestaurant['specialOpeningHours']][];
}

function compactSpots(rows: MapRestaurant[]): SpotColumns | MapRestaurant[] {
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

function readSpotRows(spots: SpotColumns | MapRestaurant[]): MapRestaurant[] {
  if (Array.isArray(spots)) return spots;
  const { fields, values, calendars } = spots;
  const columns = values.map(column => Array.isArray(column)
    ? column : column.indices.map(index => column.items[index]));
  const rows = columns[0].map((_, row) => {
    // All rows have the same fields. Avoid allocating an entry pair for every cell.
    const spot: Partial<Record<SpotField, SpotValue>> = {};
    for (let i = 0; i < fields.length; i++) spot[fields[i]] = columns[i][row];
    return spot as MapRestaurant;
  });
  for (const [index, hours] of calendars) rows[index].specialOpeningHours = hours;
  return rows;
}

export interface MapDocumentData extends Omit<InitialMapData, 'restaurants' | 'mustEats'> {
  spots: SpotColumns | MapRestaurant[];
  deferredSearch: boolean;
  mustEats: DocumentCard[];
}

function cardSpot({ _id, name, slug, lat, lng, district, address, photo }: MapRestaurant): CardSpot {
  return { _id, name, slug, lat, lng, district, address, photo };
}

/** The map document contains the already-authorized public view. Preserve separate
 * card metadata when its spot is archived or differs from the list projection. */
export function packMapDocument(data: InitialMapData, { deferredSearch = false } = {}): MapDocumentData {
  const spotIndex = new Map(data.restaurants.map((r, i) => [r._id, i]));
  const mustEats = data.mustEats.map(card => {
    const index = spotIndex.get(card.restaurant._id);
    if (index === undefined) return card;
    const projection = cardSpot(data.restaurants[index]);
    const keys = Object.keys(projection) as (keyof CardSpot)[];
    if (Object.keys(card.restaurant).length !== keys.length ||
        !keys.every(key => Object.hasOwn(card.restaurant, key) && card.restaurant[key] === projection[key])) return card;
    return { ...card, restaurant: index };
  });
  const { restaurants, ...rest } = data;
  const rows = deferredSearch ? restaurants.map(({ searchText: _, ...spot }) => spot) : restaurants;
  return { ...rest, spots: compactSpots(rows), mustEats, deferredSearch };
}

export function unpackMapDocument({ spots, mustEats, deferredSearch: _, ...rest }: MapDocumentData): InitialMapData {
  const restaurants = readSpotRows(spots);
  return {
    ...rest, restaurants,
    mustEats: mustEats.map(card => ({
      ...card,
      restaurant: typeof card.restaurant === 'number' ? cardSpot(restaurants[card.restaurant]) : card.restaurant,
    })),
  };
}

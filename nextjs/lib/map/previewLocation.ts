import { streetName } from './streetName';
import transit from '@/public/basemap/transit-berlin.json';
import type { MapRestaurant } from '@/lib/types';
import { haversineDistance } from './distance';

export function previewLocation(spot: Pick<MapRestaurant, 'address' | 'district' | 'bezirk' | 'lat' | 'lng'>) {
  const district = spot.bezirk?.name || spot.district;
  let station: string | undefined;
  let nearest = 450;
  for (const { geometry, properties } of transit.features) {
    const [lng, lat] = geometry.coordinates;
    const metres = haversineDistance(spot.lat, spot.lng, lat, lng);
    if (metres < nearest) {
      nearest = metres;
      station = properties.n;
    }
  }
  return [...new Set([station || streetName(spot.address), district].filter(Boolean))].join(' · ');
}

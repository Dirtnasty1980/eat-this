import { preload } from 'react-dom';
import type { MapRestaurant } from '@/lib/types';
import { limitMapPhotos } from '@/lib/map/canWarmMap';
import { detailPhotoSources } from '@/lib/map/spotPhoto';
import { prefetchRestaurantDetail } from '@/lib/map/useRestaurantDetail';
import { loadMapSheetDetail } from './loadMapSheetDetail';

// Pointer-down and activation share the same request and responsive cover.
// Keyboard activation and constrained connections can start directly here.
export function prepareSpotDetail(spot: MapRestaurant) {
  prefetchRestaurantDetail(spot.slug);
  if (!spot.photo) return;
  const { src, srcSet, sizes } = detailPhotoSources(spot.photo);
  preload(src, { as: 'image', imageSrcSet: srcSet, imageSizes: sizes, fetchPriority: 'high' });
}

export function warmSpotDetail(spot: MapRestaurant, event: React.PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || !navigator.onLine || limitMapPhotos()) return;
  loadMapSheetDetail();
  prepareSpotDetail(spot);
}

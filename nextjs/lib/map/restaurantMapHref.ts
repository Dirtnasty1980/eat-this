import type { Restaurant } from '@/lib/types';

/** Die Map enthält nur aktive Spots. */
export function restaurantMapHref({ slug, isClosed, isOpen }: Pick<Restaurant, 'slug' | 'isClosed' | 'isOpen'>) {
  return isClosed || isOpen === false ? null : `/map?r=${encodeURIComponent(slug)}`;
}

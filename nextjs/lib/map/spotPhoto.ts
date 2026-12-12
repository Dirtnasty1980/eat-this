import sanityImageLoader from '@/lib/sanityImageLoader';
import { sanityCroppedSources, sanityImageSize, sanitySrcSet } from '@/lib/sanity-image-presets';

export const LIST_PHOTO_SIZES = '(max-width: 1023.98px) 94vw, 400px';

/** Widths for a full gallery photo or the list's fixed 4:3 window. */
const SPOT_PHOTO_WIDTHS = [400, 600, 700, 800, 900, 1200, 1600, 2400] as const;

// Match the cover height in RestaurantHero.module.css so preview, preload
// and gallery choose the same file, even when a wide photo fills a tall slot.
export function detailPhotoSources(src: string) {
  const size = sanityImageSize(src);
  const ratio = size?.height ? (size.width / size.height).toFixed(3) : '1';
  const sizes = [
    `(orientation: landscape) and (max-height: 500px) and (min-width: 600px) and (max-width: 1023.98px) max(380px, 285px * ${ratio})`,
    `(max-width: 1023.98px) max(100vw, clamp(300px, 48svh, 430px) * ${ratio})`,
    `max(430px, clamp(220px, 41dvh, 430px) * ${ratio})`,
  ].join(', ');
  return {
    src: sanityImageLoader({ src, width: 1200 }),
    srcSet: sanitySrcSet(src, [...SPOT_PHOTO_WIDTHS]),
    sizes,
  };
}

export function listPhotoSources(src: string) {
  return sanityCroppedSources(src, [...SPOT_PHOTO_WIDTHS], 4 / 3) ?? {
    src: sanityImageLoader({ src, width: 600 }),
    srcSet: sanitySrcSet(src, [...SPOT_PHOTO_WIDTHS]),
  };
}

import sanityImageLoader from '@/lib/sanityImageLoader';
import { sanityCroppedSources, sanityImageSize, sanitySrcSet } from '@/lib/sanity-image-presets';

export const LIST_PHOTO_SIZES = '(max-width: 1023.98px) 100vw, 400px';

/** Widths for a full gallery photo or the list's fixed 20:11 window. */
const SPOT_PHOTO_WIDTHS = [400, 600, 700, 800, 900, 1200, 1600, 2400] as const;

// Match the cover height in RestaurantHero.module.css so preview, preload
// and gallery choose the same file, even when a wide photo fills a tall slot.
export function detailPhotoSources(src: string) {
  const size = sanityImageSize(src);
  const ratio = size?.height ? (size.width / size.height).toFixed(3) : '1';
  const sizes = [
    `(orientation: landscape) and (max-height: 500px) and (min-width: 600px) and (max-width: 1023.98px) max(min(42vw, 360px), clamp(144px, 42svh, 176px) * ${ratio})`,
    `(orientation: portrait) and (max-width: 767.98px) max(100vw, clamp(200px, min(100vw, 66svh - 200px), 480px) * ${ratio})`,
    `(max-width: 1023.98px) max(100vw, clamp(240px, min(100vw, 44svh), 480px) * ${ratio})`,
    `max(420px, clamp(240px, min(420px, 44svh), 480px) * ${ratio})`,
  ].join(', ');
  return {
    src: sanityImageLoader({ src, width: 1200 }),
    srcSet: sanitySrcSet(src, [...SPOT_PHOTO_WIDTHS]),
    sizes,
  };
}

// The sheet shows a cropped thumbnail, never the full gallery image. Keep
// its smaller variants shared by the server, the first search and the list.
const LIST_PHOTO_WIDTHS = [400, 600, 740, 800, 900, 1200, 1600, 2400];

export function listPhotoSources(src: string) {
  return sanityCroppedSources(src, LIST_PHOTO_WIDTHS, 20 / 11, 65) ?? {
    src: sanityImageLoader({ src, width: 600 }),
    srcSet: sanitySrcSet(src, [...SPOT_PHOTO_WIDTHS]),
  };
}

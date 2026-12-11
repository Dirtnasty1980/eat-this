import sanityImageLoader from '@/lib/sanityImageLoader';
import { sanityCroppedSources, sanitySrcSet } from '@/lib/sanity-image-presets';

export const LIST_PHOTO_SIZES = '(max-width: 1023.98px) 94vw, 400px';

/** Widths for a full gallery photo or the list's fixed 4:3 window. */
const SPOT_PHOTO_WIDTHS = [400, 600, 700, 800, 900, 1200, 1600, 2400] as const;

/** The largest width, for a plain `src` or a CSS background. */
const SPOT_PHOTO_MAX_WIDTH = SPOT_PHOTO_WIDTHS[SPOT_PHOTO_WIDTHS.length - 1];

export function spotPhotoSrc(src: string): string {
  return sanityImageLoader({ src, width: SPOT_PHOTO_MAX_WIDTH });
}

export function spotPhotoSrcSet(src: string): string {
  return sanitySrcSet(src, [...SPOT_PHOTO_WIDTHS]) ?? '';
}

export function listPhotoSources(src: string) {
  return sanityCroppedSources(src, [...SPOT_PHOTO_WIDTHS], 4 / 3) ?? {
    src: sanityImageLoader({ src, width: 600 }),
    srcSet: spotPhotoSrcSet(src),
  };
}

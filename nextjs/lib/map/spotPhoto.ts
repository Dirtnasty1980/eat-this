import sanityImageLoader from '@/lib/sanityImageLoader';
import { sanityImageSize, sanitySrcSet } from '@/lib/sanity-image-presets';

// The list clips the exact gallery file with object-fit. Opening a spot
// can reuse the decoded photo at the same viewport and pixel ratio.
const SPOT_PHOTO_WIDTHS = [400, 420, 600, 700, 800, 900, 1200, 1600, 2400] as const;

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
    src: sanityImageLoader({ src, width: 1200, quality: 75 }),
    srcSet: sanitySrcSet(src, [...SPOT_PHOTO_WIDTHS], 75),
    sizes,
  };
}

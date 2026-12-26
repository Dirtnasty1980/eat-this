import 'server-only';

import type { ImgHTMLAttributes } from 'react';
import sharp from 'sharp';

// Bake only the visible fan into the static page. The responsive Sanity
// image remains available if generation or AVIF decoding is unsupported.
async function fanSource(src: string, lead: boolean) {
  if (!src.startsWith('https://cdn.sanity.io/images/')) return;
  try {
    const response = await fetch(src, {
      cache: 'force-cache',
      redirect: 'error',
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return;
    const input = await response.arrayBuffer();
    // The static document carries the artwork in both HTML and the RSC payload.
    // Give detailed photos one smaller pass before falling back to the CDN.
    for (const width of [lead ? 480 : 384, 300]) {
      const image = await sharp(input)
        .resize({ width, height: width * 4 / 3, fit: 'inside', withoutEnlargement: true })
        .avif({ quality: 38, chromaSubsampling: '4:2:0' })
        .toBuffer();
      if (image.length <= 12 * 1024) return `data:image/avif;base64,${image.toString('base64')}`;
    }
  } catch {
    // A missing derivative must not prevent the magazine from publishing.
  }
}

export default async function NewsFanImage({ alt, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const source = typeof props.src === 'string' && await fanSource(props.src, props.fetchPriority === 'high');
  return (
    <picture>
      {source && <source type="image/avif" srcSet={source} />}
      <img {...props} alt={alt} decoding="auto" />
    </picture>
  );
}

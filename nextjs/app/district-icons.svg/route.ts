import geography from '@/lib/berlin-discovery-map.json';
import { districtFrame } from '@/lib/districtFrame';

export const dynamic = 'force-static';

// One cached sprite. Each district fits its own viewport independently.
export function GET() {
  const icons = geography.regions.map(({ slug, path }) =>
    `<symbol id="${slug}" viewBox="${districtFrame(path).viewBox}"><path d="${path}" fill-rule="evenodd"/></symbol>`
  ).join('');
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg">${icons}</svg>`, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}

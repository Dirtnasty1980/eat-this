import geography from '@/lib/berlin-discovery-map.json';

// Ein gemeinsamer Umriss für alle Spot-Seiten. Farben und der hervorgehobene
// Bezirk kommen vom jeweiligen Link, die Geometrie bleibt im Browser-Cache.
export const dynamic = 'force-static';

export function GET() {
  const regions = geography.regions.map(area =>
    `<path id="${area.slug}" d="${area.path}" vector-effect="non-scaling-stroke"/>`
  ).join('');
  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 550">
      <path id="outline" d="${geography.outline}" vector-effect="non-scaling-stroke"/>
      <g id="boundaries">${regions}</g>
    </svg>`,
    { headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=86400',
    } }
  );
}

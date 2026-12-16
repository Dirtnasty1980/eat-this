import geography from '@/lib/berlin-discovery-map.json';

// The same district polygons as the picker, transformed back to geographic
// coordinates. Each absolute M…Z subpath is a separate piece of the district.
export function districtArea(name: string) {
  const region = geography.regions.find(area => area.name === name);
  if (!region) return null;
  const { west, north, xScale, yScale } = geography.projection;
  const rings = region.path.split('Z').filter(Boolean).map(part => {
    const ring = Array.from(part.matchAll(/[ML]([\d.-]+),([\d.-]+)/g), ([, x, y]) =>
      [west + Number(x) / xScale, north - Number(y) / yScale]
    );
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (last[0] !== first[0] || last[1] !== first[1]) ring.push(first);
    return ring;
  });
  const geometry = { type: 'MultiPolygon' as const, coordinates: rings.map(ring => [ring]) };
  return {
    name,
    geometry,
    points: rings.flatMap(ring => ring.map(([lng, lat]) => ({ lng, lat }))),
  };
}

export type DistrictArea = NonNullable<ReturnType<typeof districtArea>>;

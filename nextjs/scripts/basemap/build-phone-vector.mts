// Compile the phone's first vector view from the same local MVT tiles and
// palette as MapLibre. No client-side protobuf decoder or WebGL context needed.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { featureFilter, type StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import { PbfReader } from 'pbf';
import { OVERVIEW_GRID, PHONE_VIEW } from '../../lib/map/cityOverview';

const tileSize = 512;
const scale = 8; // native 4096-unit OpenMapTiles coordinates
const { left, top, width, height } = PHONE_VIEW;
const tileX = OVERVIEW_GRID.x / 2 + left / tileSize;
const tileY = OVERVIEW_GRID.y / 2;
if (!Number.isInteger(tileX) || width !== tileSize) throw Error('Phone view must span one vector column');
const rows = [];
for (let row = Math.floor(top / tileSize); row < Math.ceil((top + height) / tileSize); row++) {
  const file = 'public/basemap/streets/' + tileX + '-' + (tileY + row) + '.pbf.gz';
  const tile = new VectorTile(new PbfReader(gunzipSync(readFileSync(file))));
  rows.push({ tile, dy: (row * tileSize - top) * scale });
}

type Point = { x: number; y: number };

// Roads are split at intersections in the source. Round joins and round
// caps cover the same area, so identical endpoints can share one stroke.
function joinLines(lines: Point[][]) {
  const ends = new Map<number, Point[][]>();
  const key = (point: Point) => point.y * 65536 + point.x;
  for (const line of lines) {
    for (const point of [line[0], line.at(-1)!]) {
      const id = key(point);
      if (!ends.has(id)) ends.set(id, []);
      ends.get(id)!.push(line);
    }
  }
  const remaining = new Set(lines);
  const paths = [];
  for (const line of lines) {
    if (!remaining.delete(line)) continue;
    const points = line.slice();
    for (let side = 0; side < 2; side++) {
      points.reverse();
      while (true) {
        const id = key(points.at(-1)!);
        const next = ends.get(id)?.find(other => remaining.has(other));
        if (!next) break;
        remaining.delete(next);
        if (key(next[0]) !== id) next.reverse();
        points.push(...next.slice(1));
      }
    }
    paths.push(points);
  }
  return paths;
}

function path(points: Point[], closed: boolean) {
  let x = points[0].x, y = points[0].y;
  let d = '';
  const end = closed && points.at(-1)?.x === x && points.at(-1)?.y === y ? points.length - 1 : points.length;
  for (let i = 1; i < end; i++) {
    const p = points[i];
    if (i + 1 < end) {
      const next = points[i + 1];
      const cross = (p.x - x) * (next.y - y) - (p.y - y) * (next.x - x);
      if (Math.abs(cross) < Math.hypot(next.x - x, next.y - y) &&
          (p.x - x) * (next.x - p.x) + (p.y - y) * (next.y - p.y) >= 0) continue;
    }
    d += (d && p.x >= x ? ' ' : '') + (p.x - x) + (p.y >= y ? ' ' : '') + (p.y - y);
    x = p.x;
    y = p.y;
  }
  return d ? 'M' + points[0].x + ' ' + points[0].y + 'l' + d + (closed ? 'z' : '') : '';
}

// Keep type at its CSS size as the geometry scales. Label coordinates
// are measured in CSS pixels from the same origin as the opening grid.
const labels = new Map<string, { name: string; kind: string; x: number; y: number; angle: number }>();
for (const { tile, dy } of rows) {
  const places = tile.layers.place;
  for (let i = 0; i < places.length; i++) {
    const place = places.feature(i);
    const kind = place.properties.class;
    if (kind !== 'city' && kind !== 'suburb') continue;
    const point = place.loadGeometry()[0][0];
    const y = point.y + dy;
    if (point.x < 0 || point.x > width * scale || y < 0 || y > height * scale) continue;
    const name = String(place.properties['name:de'] ?? place.properties.name).toUpperCase();
    labels.set(name, { name, kind, x: left + point.x / scale, y: top + y / scale, angle: 0 });
  }
}
// Positions along curves in the zoom-12 street and waterway layers.
for (const [name, x, y, angle] of [
  ['Spree', 1416, 1269, 39], ['Urbanstraße', 1345, 1447, 23], ['Columbiadamm', 1341, 1548, 16],
] as const) labels.set(name, { name, kind: 'line', x, y, angle });
writeFileSync('lib/map/phoneLabels.json', JSON.stringify([...labels.values()], null, 2) + '\n');

for (const theme of ['light', 'dark']) {
  const style: StyleSpecification = JSON.parse(readFileSync('public/basemap/style' + (theme === 'dark' ? '-dark' : '') + '.json', 'utf8'));
  const paints = new Map(style.layers.map(l => [l.id, l.paint as Record<string, unknown>]));
  const color = (id: string, type: string) => paints.get(id)![type + '-color'];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width * scale} ${height * scale}" preserveAspectRatio="none">`;
  // Use one district ground colour underneath the street network.
  svg += `<rect width="100%" height="100%" fill="${color('land', 'fill')}"/>`;
  svg += '<clipPath id="tile"><rect width="4096" height="4096"/></clipPath>';
  for (const { tile, dy } of rows) {
    // MVT contains a margin of neighbouring geometry. Clip it only after
    // stroking the lines so roads cross tile edges without a gap.
    svg += `<g transform="translate(0 ${dy})" clip-path="url(#tile)" stroke-linejoin="round" stroke-linecap="round">`;
    for (const layer of style.layers) {
      if (layer.id === 'land') continue;
      if ((layer.type !== 'line' && layer.type !== 'fill') || (layer.minzoom ?? 0) > 12) continue;
      const source = tile.layers[layer['source-layer']!];
      if (!source) continue;
      if (source.extent !== 4096) throw Error('Unexpected vector extent');
      const road = layer.id.startsWith('road-');
      const casing = layer.id.endsWith('-casing');
      const key = layer.id.replace('-casing', '') + '-' + (dy + top * scale);
      const paint = paints.get(layer.id)!;
      if (layer.type === 'line') {
        const stops = paint['line-width'] as (number | string)[];
        const line = Number(stops[stops.indexOf(12) + 1]) * scale;
        if (!line) throw Error('Missing zoom 12 width for ' + layer.id);
        svg += `<g fill="none" stroke="${paint['line-color']}" stroke-width="${line}">`;
        if (road && !casing) {
          svg += `<use xlink:href="#${key}"/></g>`;
          continue;
        }
      } else {
        svg += `<g fill="${paint['fill-color']}" opacity="${paint['fill-opacity'] ?? 1}">`;
      }
      const filter = featureFilter(layer.filter, layer.id).filter;
      const lines: Point[][] = [];
      for (let i = 0; i < source.length; i++) {
        const feature = source.feature(i);
        if (!filter({ zoom: 12 }, feature)) continue;
        const [west, min, east, max] = feature.bbox();
        if (east < -32 || west > width * scale + 32) continue;
        if (max + dy < -32 || min + dy > height * scale + 32) continue;
        for (const points of feature.loadGeometry()) {
          if (points.length < 2 || points.every(p => p.y + dy < -32) ||
              points.every(p => p.y + dy > height * scale + 32)) continue;
          lines.push(points);
        }
      }
      const paths = layer.type === 'line' ? joinLines(lines) : lines;
      const d = paths.map(points => path(points, layer.type === 'fill')).join('');
      svg += `<path id="${key}" d="${d}"/></g>`;
    }
    svg += '</g>';
  }
  svg += '</svg>';
  const data = gzipSync(svg, { level: 9 });
  writeFileSync('public/basemap/overview/' + theme + '/phone-vector.svg.gz', data);
  console.log(theme, data.length, 'bytes');
}

// OpenFreeMap / OpenMapTiles, data © OpenStreetMap contributors (ODbL).
// Refresh together with changes to the basemap filters and bump STREET_REVISION.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { featureFilter, type StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import { fromVectorTileJs, type VectorTileLike, type VectorTileFeatureLike, type VectorTileLayerLike } from '@maplibre/vt-pbf';
import { PbfReader } from 'pbf';
import { STREET_GRIDS } from '../lib/map/streetTiles';

const base = 'public/basemap';
const style: StyleSpecification = JSON.parse(await readFile(base + '/style.json', 'utf8'));
const layers = style.layers.filter(layer => 'source-layer' in layer);
const filters = layers.filter(layer => layer['source-layer'] === 'poi')
  .map(layer => featureFilter(layer.filter, layer.id).filter);

// The road styles depend on class and tunnel/bridge status. Keep every line
// intact, but let the worker evaluate those filters once per group. Street
// names use a separate layer and retain their individual placement geometry.
function groupRoads(layer: VectorTileLayerLike): VectorTileLayerLike {
  const groups = new Map<string, VectorTileFeatureLike>();
  const features: VectorTileFeatureLike[] = [];
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    if (feature.type !== 2) {
      features.push(feature);
      continue;
    }
    const { class: road, brunnel } = feature.properties;
    const key = JSON.stringify([road, brunnel]);
    let group = groups.get(key);
    if (!group) {
      const lines: ReturnType<typeof feature.loadGeometry> = [];
      const properties: VectorTileFeatureLike['properties'] = {};
      if (road !== undefined) properties.class = road;
      if (brunnel !== undefined) properties.brunnel = brunnel;
      group = { type: 2, extent: layer.extent, properties, id: undefined, loadGeometry: () => lines };
      groups.set(key, group);
      features.push(group);
    }
    for (const line of feature.loadGeometry()) group.loadGeometry().push(line);
  }
  return {
    name: layer.name, version: layer.version, extent: layer.extent,
    length: features.length, feature: index => features[index],
  };
}

// Street labels and geometry stay intact. Retain the POIs used by the style
// at any supported detail zoom, dropping their unused neighbours and strings.
function compact(bytes: Uint8Array, zoom: number) {
  const source = new VectorTile(new PbfReader(bytes));
  if (!source.layers.transportation) throw Error('Missing street geometry');
  const tile: VectorTileLike = { layers: {} };
  for (const [name, layer] of Object.entries(source.layers)) {
    if (!layers.some(l => l['source-layer'] === name)) continue;
    if (name === 'transportation' && (zoom === 12 || zoom === 13)) {
      tile.layers[name] = groupRoads(layer);
      continue;
    }
    if (name !== 'poi') {
      tile.layers[name] = layer;
      continue;
    }
    const kept: ReturnType<typeof layer.feature>[] = [];
    for (let i = 0; i < layer.length; i++) {
      const item = layer.feature(i);
      if (filters.some(filter => filter({ zoom: 16 }, item))) kept.push(item);
    }
    if (kept.length) tile.layers[name] = {
      name, version: layer.version, extent: layer.extent,
      length: kept.length, feature: index => kept[index],
    };
  }
  return gzipSync(fromVectorTileJs(tile), { level: 9 });
}

const source = style.sources.carto;
if (source.type !== 'vector' || !source.url) throw Error('Missing vector source');
const manifest = await fetch(source.url);
if (!manifest.ok) throw Error('TileJSON ' + manifest.status);
const { tiles: [template] } = await manifest.json();
console.log(template);
await mkdir(base + '/streets', { recursive: true });
const levels = process.argv.slice(2).map(Number);
for (const { zoom, x, y, size } of STREET_GRIDS) {
  if (levels.length && !levels.includes(zoom)) continue;
  console.log('Zoom', zoom);
  for (let i = x; i < x + size; i++) {
    for (let j = y; j < y + size; j++) {
      const url = template.replace('{z}', String(zoom)).replace('{x}', String(i)).replace('{y}', String(j));
      const response = await fetch(url);
      if (!response.ok) throw Error(url + ' returned ' + response.status);
      const bytes = compact(new Uint8Array(await response.arrayBuffer()), zoom);
      await writeFile(base + '/streets/' + i + '-' + j + '.pbf.gz', bytes);
    }
  }
}

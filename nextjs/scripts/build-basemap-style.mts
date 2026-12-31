import { readFileSync, writeFileSync } from 'node:fs';
import type { FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

const dark = process.argv.includes('--dark');
const palette = dark ? {
  ground: '#191816', land: '#211f1c', block: '#302d29', rim: '#393630', park: '#304235',
  trees: '#3a5140', water: '#30545e', channel: '#40646d', road: '#514d47', main: '#75685b',
  casing: '#26231f', text: '#c4beb3', street: '#ede8df', halo: '#211f1c',
} : {
  ground: '#eeeae3', land: '#e8e5df', block: '#d8d3cb', rim: '#cdc8bf', park: '#d0d9c6',
  trees: '#b8c8af', water: '#a5c5ce', channel: '#91b4be', road: '#faf9f5', main: '#fffaf1',
  casing: '#cec8bf', text: '#615a51', street: '#39342e', halo: '#f5f2eb',
};

const source = 'carto';
const matches = (...classes: string[]): FilterSpecification => ['match', ['get', 'class'], classes, true, false];
const roads = [
  { id: 'service', classes: ['service', 'track'], width: 2.3 },
  { id: 'minor', classes: ['minor', 'unclassified', 'residential'], width: 5 },
  { id: 'secondary', classes: ['tertiary', 'secondary'], width: 7.5 },
  { id: 'primary', classes: ['primary', 'trunk', 'motorway'], width: 10.4 },
];

function roadLayers(casing: boolean): LayerSpecification[] {
  return roads.map(({ id, classes, width }, i) => {
    const edge = casing ? 1.3 : 0;
    return {
      id: 'road-' + id + (casing ? '-casing' : ''), type: 'line', source, 'source-layer': 'transportation',
      filter: ['all', matches(...classes), ['!=', ['get', 'brunnel'], 'tunnel']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': casing ? palette.casing : i > 1 ? palette.main : palette.road,
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.3, 12, width * 0.4 + edge,
          15, width + edge, 17, width * 2.7 + edge] },
    };
  });
}

// Preserve the CARTO zoom hierarchy for place, park and water names.
const upstream: StyleSpecification = JSON.parse(readFileSync(new URL('./basemap/dark-matter.upstream.json', import.meta.url), 'utf8'));
const labels = upstream.layers.filter(layer => layer.type === 'symbol' && !layer.id.startsWith('roadname'));
for (const label of labels) {
  if (label.type !== 'symbol' || !label.layout) continue;
  delete label.layout['icon-image'];
  label.layout['text-font'] = ['Noto Sans Regular'];
  if (label.id === 'place_suburbs') {
    label.layout['text-letter-spacing'] = 0.12;
    label.layout['text-transform'] = 'uppercase';
  }
  if (label.id === 'place_city_r5' || label.id === 'place_city_r6') {
    label.layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 8, 12, 14, 15];
  }
  label.paint = { 'text-color': palette.text, 'text-halo-color': palette.halo, 'text-halo-width': 1.4 };
}

const style: StyleSpecification = {
  version: 8, name: dark ? 'Eat This Nacht' : 'Eat This City',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { [source]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': palette.ground } },
    { id: 'land', type: 'fill', source, 'source-layer': 'landuse', filter: matches('residential', 'commercial', 'retail'), paint: { 'fill-color': palette.land } },
    { id: 'green', type: 'fill', source, 'source-layer': 'landcover', filter: matches('grass', 'wood', 'forest', 'recreation_ground', 'garden'), paint: { 'fill-color': palette.park } },
    { id: 'green-use', type: 'fill', source, 'source-layer': 'landuse', filter: matches('park', 'cemetery', 'recreation_ground', 'allotments', 'garden'), paint: { 'fill-color': palette.park } },
    { id: 'parks', type: 'fill', source, 'source-layer': 'park', paint: { 'fill-color': palette.trees, 'fill-opacity': 0.65 } },
    { id: 'waterway', type: 'line', source, 'source-layer': 'waterway', paint: { 'line-color': palette.channel, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2, 16, 6] } },
    { id: 'water', type: 'fill', source, 'source-layer': 'water', paint: { 'fill-color': palette.water, 'fill-outline-color': palette.channel } },
    { id: 'building', type: 'fill', source, 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': palette.block, 'fill-outline-color': palette.rim } },
    ...roadLayers(true), ...roadLayers(false),
    { id: 'street-names', type: 'symbol', source, 'source-layer': 'transportation_name',
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 145, 'text-field': ['coalesce', ['get', 'name:de'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 9.5, 14, 11, 16, 12.5],
        'text-letter-spacing': 0.015, 'text-max-angle': 32, 'text-padding': 4 },
      paint: { 'text-color': ['interpolate', ['linear'], ['zoom'], 12, palette.text, 14, palette.street],
        'text-halo-color': palette.halo, 'text-halo-width': 1.5 } },
    ...labels,
  ],
};
const output = new URL('../public/basemap/' + (dark ? 'style-dark.json' : 'style.json'), import.meta.url);
writeFileSync(output, JSON.stringify(style, null, 2) + '\n');

import { shouldPreparePhoneStreets, prepareStreetSupport } from '../lib/map/canWarmMap';
import { afterOpeningPaint } from '../app/components/map/afterOpeningPaint';
import { afterOpeningMedia } from './afterOpeningMedia';

declare const RUNTIME_FILES: string[];
declare const PHONE_FILES: string[];

// The initial HTML already contains the page, links, menu and map controls.
const entry = document.currentScript as HTMLScriptElement;
const source = new URL(entry.src);
const base = new URL('../../', source);
function asset(file: string) {
  const path = file.split('/').map(encodeURIComponent).join('/');
  return new URL(path, base).href + source.search;
}

function start() {
  // Register the map bundles before main-app starts resolving their modules.
  // Downloads stay parallel. The controller and Leaflet are independent.
  const ordered = RUNTIME_FILES.filter(file => /\/map-(page|shared)\./.test(file));
  if (ordered.length) ordered.push(...RUNTIME_FILES.filter(file => file.includes('/main-app-')));
  for (const file of [...RUNTIME_FILES.filter(file => !ordered.includes(file)), ...ordered]) {
    const script = document.createElement('script');
    script.src = asset(file);
    script.fetchPriority = 'high';
    script.async = !ordered.includes(file);
    document.head.appendChild(script);
  }
}

async function preparePhoneFiles() {
  if (!await prepareStreetSupport() || !shouldPreparePhoneStreets()) return;
  // The renderer starts its own worker. A fetch preload cannot be
  // shared with Worker on a cold visit when the HTTP cache is disabled.
  for (const file of PHONE_FILES) {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.fetchPriority = 'low';
    link.as = file.endsWith('.css') ? 'style' : 'script';
    link.href = asset(file);
    document.head.appendChild(link);
  }
}

// Prepare GPU and street bundles immediately. Give the first visible frame
// priority over the app runtime without waiting for the artwork download.
if (!matchMedia('(max-width: 767px)').matches) start();
else if (PHONE_FILES.length && shouldPreparePhoneStreets()) {
  void preparePhoneFiles();
  afterOpeningPaint(start);
} else afterOpeningMedia(start);

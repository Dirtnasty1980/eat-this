import { afterOpeningPaint } from '../app/components/map/afterOpeningPaint';

declare const RUNTIME_FILES: string[];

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

// Larger screens can start immediately. Input bypasses the wait on phones.
if (matchMedia('(max-width: 767px)').matches) afterOpeningPaint(start);
else start();

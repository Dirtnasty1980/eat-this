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

function load(files: string[]) {
  for (const file of files) {
    const script = document.createElement('script');
    script.src = asset(file);
    script.fetchPriority = 'high';
    script.async = true;
    document.head.appendChild(script);
  }
}

// On a streaming phone overview, give the two text faces and the largest
// React chunks a head start. The shorter map scripts can catch up while
// those chunks download. Never wait for Adobe, Leaflet or a stalled stream.
function start(reason: 'ready' | 'input' | 'timeout') {
  if (reason !== 'ready' || document.readyState !== 'loading' ||
      !document.documentElement.hasAttribute('data-map-at-top')) {
    load(RUNTIME_FILES);
    return;
  }

  const later = RUNTIME_FILES.filter(file => /\/map-(page|controller)\./.test(file));
  load(RUNTIME_FILES.filter(file => !later.includes(file)));
  const pending = new AbortController();
  const finish = () => {
    pending.abort();
    clearTimeout(deadline);
    load(later);
  };
  const deadline = window.setTimeout(finish, 700);
  for (const event of ['DOMContentLoaded', 'pointerdown', 'keydown', 'focusin', 'wheel']) {
    document.addEventListener(event, finish, { capture: true, signal: pending.signal });
  }
}

if (matchMedia('(max-width: 767px)').matches) afterOpeningPaint(start);
else load(RUNTIME_FILES);

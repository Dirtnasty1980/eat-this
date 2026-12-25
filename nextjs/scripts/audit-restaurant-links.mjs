// Nach npm run build:isolated. Pro Ziel zählt jede verlinkende Seite nur einmal.
import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const root = '.next-verify/server/app';
for (const locale of ['de', 'en']) {
  const prefix = locale === 'de' ? '' : '/en';
  const targets = new Set();
  const sources = new Map();
  for (const section of ['restaurant', 'bezirk', 'kategorie', 'news']) {
    const dir = `${root}/${locale}/${section}`;
    for (const file of readdirSync(dir).filter(name => name.endsWith('.html'))) {
      const path = `${prefix}/${section}/${file.slice(0, -5)}`;
      const html = readFileSync(`${dir}/${file}`, 'utf8');
      const doc = JSDOM.fragment(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''));
      if (doc.querySelector('meta[name="robots"]')?.content.includes('noindex')) continue;
      const canonical = doc.querySelector('link[rel="canonical"]')?.href;
      if (canonical && new URL(canonical).pathname !== path) continue;
      if (section === 'restaurant') targets.add(path);
      for (const link of doc.querySelectorAll('main a[href]')) {
        const to = link.getAttribute('href').split(/[?#]/)[0];
        if (!to.startsWith(`${prefix}/restaurant/`) || to === path || link.relList.contains('nofollow')) continue;
        if (!sources.has(to)) sources.set(to, new Set());
        sources.get(to).add(path);
      }
    }
  }

  if (!targets.size) throw new Error(`Keine Restaurantseiten für ${locale} im Build`);
  let weak = 0;
  let withoutPeer = 0;
  for (const path of targets) {
    const from = sources.get(path) ?? new Set();
    if (![...from].some(url => url.startsWith(`${prefix}/restaurant/`))) withoutPeer++;
    if (from.size < 3) {
      weak++;
      console.warn(`${path} · ${from.size} verlinkende Seiten`);
    }
  }
  console.log(`${locale}: ${targets.size} Restaurants, ${weak} mit weniger als drei Quellen, ${withoutPeer} ohne Link von einem anderen Restaurant.`);
}

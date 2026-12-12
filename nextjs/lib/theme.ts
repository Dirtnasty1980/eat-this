/** One explicit light/dark preference for every page and the map. */
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'et-theme';
const ATTR = 'data-theme';

export function currentTheme(): Theme {
  return document.documentElement.getAttribute(ATTR) === 'dark' ? 'dark' : 'light';
}

// The map response uses this hint for its initial raster sources and preload.
export function syncThemeHint(theme: Theme): void {
  try {
    const dark = document.cookie.split('; ').includes(THEME_KEY + '=dark');
    if (dark !== (theme === 'dark')) {
      document.cookie = THEME_KEY + '=dark; Path=/; SameSite=Lax; Max-Age=' +
        (theme === 'dark' ? 31536000 : 0);
    }
  } catch {}
}

export function setTheme(theme: Theme): void {
  const html = document.documentElement;
  html.setAttribute(ATTR, theme);
  // Ohne Speicher (privates Fenster, gesperrte Website-Daten) gilt die Wahl
  // eben nur bis zum Neuladen.
  try {
    localStorage.setItem(THEME_KEY, theme);
    syncThemeHint(theme);
  } catch {}
}

/** Meldet jeden Wechsel am Attribut — auch den, den der Bootstrap vor dem
 *  Hydrieren gesetzt hat, damit die Knöpfe im Menü dieselbe Wahl zeigen. */
export function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [ATTR] });
  return () => observer.disconnect();
}

/** Standalone error documents have no locale layout to restore the preference. */
export const ERROR_THEME_BOOTSTRAP =
  "try{if(localStorage.getItem('et-theme')==='dark')document.documentElement.setAttribute('data-theme','dark');}catch(_){}";

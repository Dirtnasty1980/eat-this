export type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

export const THEME_KEY = 'et-theme';
const ATTR = 'data-theme';
const SYSTEM = 'data-theme-system';
const DARK_QUERY = '(prefers-color-scheme: dark)';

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

export function themePreference(): ThemePreference {
  return document.documentElement.hasAttribute(SYSTEM) ? 'system' : currentTheme();
}

export function applyTheme(preference: ThemePreference): void {
  const html = document.documentElement;
  const system = preference === 'system';
  html.toggleAttribute(SYSTEM, system);
  const dark = system ? window.matchMedia?.(DARK_QUERY).matches : preference === 'dark';
  html.setAttribute(ATTR, dark ? 'dark' : 'light');
}

export function setTheme(preference: ThemePreference): void {
  applyTheme(preference);
  try {
    syncThemeHint(currentTheme());
    localStorage.setItem(THEME_KEY, preference);
  } catch {
    // Ohne Speicher gilt die Wahl bis zum Neuladen.
  }
}

export function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [ATTR, SYSTEM] });
  return () => observer.disconnect();
}

// Vor dem ersten Paint für alle Layouts. Die Map liest immer die aufgelöste Palette.
export const THEME_BOOTSTRAP = `(function(){
  var html=document.documentElement;
  var media=window.matchMedia && window.matchMedia('${DARK_QUERY}');
  function sync(){
    if(html.hasAttribute('${SYSTEM}'))html.setAttribute('${ATTR}',media && media.matches?'dark':'light');
  }
  if(media && media.addEventListener)media.addEventListener('change',sync);
  try{
    var choice=localStorage.getItem('${THEME_KEY}');
    if(choice==='system'){html.setAttribute('${SYSTEM}','');sync();}
    else if(choice==='dark')html.setAttribute('${ATTR}','dark');
  }catch(_){}
})();`;

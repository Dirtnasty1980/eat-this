export function basemapStyle(theme: 'light' | 'dark') {
  return theme === 'dark' ? '/basemap/style-dark.json' : '/basemap/style.json';
}

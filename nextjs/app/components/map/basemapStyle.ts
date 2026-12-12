import { BASEMAP_REVISION } from '@/lib/map/cityOverview';

export function basemapStyle(theme: 'light' | 'dark') {
  return (theme === 'dark' ? '/basemap/style-dark.json' : '/basemap/style.json') + '?v=' + BASEMAP_REVISION;
}

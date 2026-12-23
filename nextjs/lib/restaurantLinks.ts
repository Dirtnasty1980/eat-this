import { safeHttpUrl } from './safeHttpUrl';
import type { Restaurant } from './types';

// Titel, sichtbarer Link und JSON-LD verwenden dieselbe Speisekarte.
export function restaurantMenuUrl(spot: Pick<Restaurant, 'isOpen' | 'isClosed' | 'menuUrl'>) {
  if (spot.isOpen === false || spot.isClosed) return null;
  const url = safeHttpUrl(spot.menuUrl);
  if (!url) return null;
  const { hostname, username, password } = new URL(url);
  if (username || password || /(^|\.)(instagram|facebook)\.com$/i.test(hostname)) return null;
  return url;
}

export function restaurantInstagramUrl(handle?: string) {
  const name = handle?.trim().replace(/^@/, '');
  return name && /^(?!\.)[a-z0-9._]{1,30}$/i.test(name)
    ? `https://www.instagram.com/${name}/`
    : null;
}

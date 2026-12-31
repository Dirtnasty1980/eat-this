// Compact count for the favorite button: exact integers up to 999, then K
// abbreviation (1.2k / 1,2k by locale) — the social-app convention. Below 1
// returns '' (the caller renders nothing). de uses a comma decimal.
export function heartCountShort(count: number, locale = 'de'): string {
  if (!Number.isFinite(count) || count < 1) return '';
  const n = Math.floor(count);
  if (n < 1000) return String(n);
  const k = n / 1000;
  const s = k.toFixed(k < 10 ? 1 : 0).replace(/\.0$/, '');
  return (locale === 'en' ? s : s.replace('.', ',')) + 'k';
}

export function heartActionLabel(saved: boolean, locale: string) {
  return saved
    ? (locale === 'en' ? 'Remove heart' : 'Herz entfernen')
    : (locale === 'en' ? 'Heart this spot' : 'Spot herzen');
}

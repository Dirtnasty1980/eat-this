const EARTH_METRES = 6371000;

export function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return EARTH_METRES * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Walking time at an average pedestrian pace of ~80 m/min (≈ 4.8 km/h).
 * Returns null beyond ~1600 m (≈ 20 min) — anything further reads as
 * off-putting ("oh god, 90 min on foot") and the address-section's Maps
 * button is the right tool for those routes.
 */
export function formatWalkingTime(meters: number, locale: 'de' | 'en' = 'de'): string | null {
  const minutes = walkingMinutes(meters);
  return minutes === null ? null : `${minutes} ${locale === 'en' ? 'min' : 'Min'}`;
}

/** Die Gehminuten hinter formatWalkingTime, als Zahl (null ab ~1600 m). */
function walkingMinutes(meters: number): number | null {
  if (meters > 1600) return null;
  return Math.max(1, Math.ceil(meters / 80));
}

/** Approximate straight-line distance from the visitor, including after a pan. */
export function distanceLabel(meters: number, locale: 'de' | 'en'): string {
  if (meters < 10) return '< 10\u00a0m';
  if (meters < 995) return `${Math.round(meters / 10) * 10}\u00a0m`;
  const km = String(Math.round(meters / 100) / 10);
  return `${locale === 'de' ? km.replace('.', ',') : km}\u00a0km`;
}

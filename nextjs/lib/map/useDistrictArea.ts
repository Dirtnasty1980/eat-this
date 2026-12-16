import { useEffect, useState } from 'react';
import type { DistrictArea } from './districtArea';

// Keep the geometry out of the initial map bundle. Undefined means the
// selected district is loading, null allows the normal spot-only fit.
export function useDistrictArea(name: string | null) {
  const [loaded, setLoaded] = useState<{ name: string; area: DistrictArea | null } | null>(null);
  useEffect(() => {
    if (!name) return;
    let active = true;
    void import('./districtArea').then(
      ({ districtArea }) => { if (active) setLoaded({ name, area: districtArea(name) }); },
      () => { if (active) setLoaded({ name, area: null }); }
    );
    return () => { active = false; };
  }, [name]);
  return !name ? null : loaded?.name === name ? loaded.area : undefined;
}

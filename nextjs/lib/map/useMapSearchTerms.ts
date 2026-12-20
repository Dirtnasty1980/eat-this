import { useEffect, useState } from 'react';
import type { MapRestaurant } from '@/lib/types';

import { loadTerms, releaseTerms, type Terms } from './searchTerms';

// Keep the index across searches. If the network fails, names and locations
// still work locally and reopening search retries the request.
export function useMapSearchTerms(enabled: boolean, active: boolean) {
  const [terms, setTerms] = useState<Terms>();
  useEffect(() => {
    if (!enabled || !active || terms) return;
    let activeRequest = true;
    loadTerms().then(data => {
      if (activeRequest) {
        setTerms(data);
        releaseTerms();
      }
    }).catch(() => {});
    return () => { activeRequest = false; };
  }, [enabled, active, terms]);
  return enabled ? terms : undefined;
}

// Only the index sees enriched rows. The list, pins and open-now filter
// must share the original objects.
export function searchRows(rows: MapRestaurant[], terms?: Terms) {
  return terms ? rows.map(r => ({ ...r, searchText: terms[r._id] })) : rows;
}

import { useEffect, useState } from 'react';
import type { MapRestaurant } from '@/lib/types';

type Terms = Record<string, string>;

async function loadTerms(signal: AbortSignal): Promise<Terms> {
  const response = await fetch('/api/map-search', { signal });
  if (!response.ok) throw new Error('Map search unavailable');
  return response.json();
}

// Keep the index across searches. If the network fails, names and locations
// still work locally and reopening search retries the request.
export function useMapSearchTerms(enabled: boolean, active: boolean) {
  const [terms, setTerms] = useState<Terms>();
  useEffect(() => {
    if (!enabled || !active || terms) return;
    const controller = new AbortController();
    loadTerms(controller.signal).then(setTerms).catch(() => {});
    return () => controller.abort();
  }, [enabled, active, terms]);
  return enabled ? terms : undefined;
}

// Only the index sees enriched rows. The list, pins and open-now filter
// must share the original objects.
export function searchRows(rows: MapRestaurant[], terms?: Terms) {
  return terms ? rows.map(r => ({ ...r, searchText: terms[r._id] })) : rows;
}

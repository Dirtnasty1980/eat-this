'use client';
import { useEffect, useState } from 'react';
import { loadDb } from '@/lib/firebase/loadDb';

// The map reads the public count. Only the /api/heart transaction writes it.
export function useHeartCount(
  restaurantId: string | null | undefined,
  waitForResources?: () => Promise<unknown> | undefined,
): {
  count: number;
  loading: boolean;
} {
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!restaurantId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    setLoading(true);
    void (async () => {
      // Keep the large live-count SDK out of an active street-renderer download.
      // An unavailable map still allows the independent public count to subscribe.
      await waitForResources?.()?.catch(() => {});
      if (cancelled) return;
      const [{ doc, onSnapshot }, db] = await Promise.all([import('firebase/firestore'), loadDb()]);
      if (cancelled) return;
      unsubscribe = onSnapshot(
        doc(db, 'restaurants', restaurantId),
        (snap) => {
          const raw = snap.exists() ? (snap.data() as { heartCount?: unknown }).heartCount : 0;
          setCount(typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : 0);
          setLoading(false);
        },
        () => {
          setLoading(false);
        } // read denied / offline → keep last count, stop loading
      );
    })().catch(() => { if (!cancelled) setLoading(false); });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [restaurantId, waitForResources]);

  return { count, loading };
}

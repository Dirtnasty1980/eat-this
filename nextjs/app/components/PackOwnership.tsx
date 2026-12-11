'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/auth';
import { useOwnedEntitlements } from '@/lib/firebase/useOwnedEntitlements';
import type { PackCoverage } from '@/lib/pack/coverage.server';

interface Ownership {
  owned: ReadonlySet<string> | null;
  coverage: PackCoverage | null;
  failed: boolean;
}

const PackOwnershipContext = createContext<Ownership | null>(null);

export function PackOwnershipProvider({ children, initial }: { children: ReactNode; initial: PackCoverage }) {
  const { user } = useAuth();
  return <OwnedPacks key={user?.uid ?? 'guest'} initial={initial}>{children}</OwnedPacks>;
}

function OwnedPacks({ children, initial }: { children: ReactNode; initial: PackCoverage }) {
  const { user, loading } = useAuth();
  const owned = useOwnedEntitlements(loading ? null : user?.uid ?? null);
  const uid = user?.uid;
  const key = uid && owned ? JSON.stringify([uid, ...Array.from(owned).sort()]) : null;
  const [result, setResult] = useState<{ key: string; data: PackCoverage | null } | null>(null);

  useEffect(() => {
    if (!user || !key) return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch('/api/pack-coverage', {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Coverage unavailable');
        const data: PackCoverage = await response.json();
        if (!controller.signal.aborted) setResult({ key, data });
      } catch {
        if (!controller.signal.aborted) setResult({ key, data: null });
      }
    };
    void refresh();
    return () => controller.abort();
  }, [user, key]);

  const current = result?.key === key ? result : null;
  return (
    <PackOwnershipContext.Provider value={{
      owned: loading ? null : owned,
      coverage: user ? current?.data ?? null : initial,
      failed: Boolean(user && current && !current.data),
    }}>
      {children}
    </PackOwnershipContext.Provider>
  );
}

export function usePackOwnership() {
  const value = useContext(PackOwnershipContext);
  if (!value) throw new Error('Missing PackOwnershipProvider');
  return value;
}

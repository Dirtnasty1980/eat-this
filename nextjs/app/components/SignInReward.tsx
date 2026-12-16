'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { subscribeStarterPackGranted } from '@/lib/auth/signInArrival';
import AuthSurfaceLoading from './AuthSurfaceLoading';

const Panel = dynamic(() => import('./SignInRewardPanel'), {
  ssr: false,
  loading: () => <AuthSurfaceLoading layer="tour" />,
});

/** Keep the grant listener ready while tour artwork and styles load on demand. */
export default function SignInReward() {
  const [arrival, setArrival] = useState<{
    cards: string[];
    labels: Record<string, string>;
    chooseCover?: (front: number) => void;
    sequence: number;
  } | null>(null);
  useEffect(() => {
    const unsubscribe = subscribeStarterPackGranted((cards, labels, chooseCover) => {
      setArrival((previous) => ({
        cards: [...cards],
        labels,
        chooseCover,
        sequence: (previous?.sequence ?? 0) + 1,
      }));
    });
    return unsubscribe;
  }, []);
  return arrival ? (
    <Panel
      key={arrival.sequence}
      cards={arrival.cards}
      labels={arrival.labels}
      chooseCover={arrival.chooseCover}
    />
  ) : null;
}

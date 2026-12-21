'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useVisibleMustEats } from '@/lib/must-eat/useVisibleMustEats';
import type { InitialMapData } from '@/lib/map/server-initial-map-data';
import { mustEatCardSrc } from '@/lib/must-eat/cardImage';
import InViewArtwork from './InViewArtwork';
import styles from './NewsArticleShell.module.css';

const Cards = createContext<InitialMapData | null>(null);

/** Ein Datenabruf pro Artikel; die Map entscheidet auch hier über Freigaben. */
export function ArticleMustEatProvider({ initialData, children }: { initialData: InitialMapData; children: ReactNode }) {
  const data = useVisibleMustEats(initialData);
  return <Cards.Provider value={data}>{children}</Cards.Provider>;
}

export default function ArticleMustEatArtwork({ id }: { id?: string }) {
  const data = useContext(Cards);
  const card = id && data?.revealedMustEatIds.includes(id)
    ? data.mustEats.find(m => m._id === id)
    : undefined;
  const [failed, setFailed] = useState<string>();
  const face = mustEatCardSrc(card?.image, 440);
  const open = !!face && face !== failed;
  const image = open ? face : '/pics/card-back.webp?v=20261028';
  return (
    <InViewArtwork className={styles.mustEatPh} data-article-card-state={open ? 'open' : 'covered'}>
      {/* Protected artwork keeps its capability cookie through the native image request. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} onError={open ? () => setFailed(face) : undefined} width={760} height={1044} alt="" loading="lazy" decoding="async" />
    </InViewArtwork>
  );
}

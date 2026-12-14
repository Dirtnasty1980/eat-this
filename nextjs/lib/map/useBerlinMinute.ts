'use client';
import { useMemo, useSyncExternalStore } from 'react';
import { berlinNow } from './openingHours';

const currentMinute = () => Math.floor(Date.now() / 60_000);
const noTime = () => null;
const inactive = () => () => {};

function subscribe(onChange: () => void) {
  let timer: number;
  const schedule = () => {
    timer = window.setTimeout(() => {
      schedule();
      onChange();
    }, 60_000 - (Date.now() % 60_000));
  };
  schedule();
  return () => window.clearTimeout(timer);
}

/** Beim Vorrendern bleibt die Uhr leer. Liste, Filter und Detail wechseln
 *  unabhängig von der Gerätezeit am Anfang derselben Berliner Minute. */
export function useBerlinMinute(active = true) {
  const minute = useSyncExternalStore(
    active ? subscribe : inactive,
    active ? currentMinute : noTime,
    noTime
  );
  return useMemo(
    () => minute === null ? null : berlinNow(new Date(minute * 60_000)),
    [minute]
  );
}

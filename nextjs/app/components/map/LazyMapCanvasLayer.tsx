'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import { isPhoneViewport } from '@/lib/map/viewport';
import { hasMapSurfaceIntent } from './preloadMapSurface';
import type MapCanvasLayer from './MapCanvasLayer';
import styles from './MapLayout.module.css';

const PHONE_MAP_DELAY_MS = 350;

type Canvas = typeof MapCanvasLayer;

/** The map is browser-only. Keep its existing placeholder until the module
 * is ready rather than suspending an already hydrated results panel while
 * the large MapLibre dependency downloads. */
export default function LazyMapCanvasLayer(props: ComponentProps<Canvas>) {
  const [canvas, setCanvas] = useState<{ Component: Canvas } | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const [requested, setRequested] = useState(false);

  useEffect(() => {
    // Give the first filter tap a head start on a cold phone entry.
    if (!requested && isPhoneViewport() && !window.location.search && !hasMapSurfaceIntent()) {
      const timer = window.setTimeout(() => setRequested(true), PHONE_MAP_DELAY_MS);
      return () => window.clearTimeout(timer);
    }

    let active = true;
    void import('./MapCanvasLayer').then(
      (module) => { if (active) setCanvas({ Component: module.default }); },
      (reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason : new Error(String(reason)));
      }
    );
    return () => { active = false; };
  }, [requested]);

  if (error) throw error;
  if (!canvas) return (
    <div
      className={styles.mapLoading}
      aria-hidden="true"
      onPointerDown={() => setRequested(true)}
      onClick={props.onMapClick}
    />
  );
  return <canvas.Component {...props} />;
}

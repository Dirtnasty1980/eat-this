'use client';

import { startTransition, useEffect, useState, type ComponentProps } from 'react';
import type MapCanvasLayer from './MapCanvasLayer';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import styles from './MapLayout.module.css';

type Canvas = typeof MapCanvasLayer;

/** The map is browser-only. Keep its existing placeholder until the module
 * is ready rather than suspending an already hydrated results panel while
 * the large MapLibre dependency downloads. */
export default function LazyMapCanvasLayer(props: ComponentProps<Canvas>) {
  const [canvas, setCanvas] = useState<{ Component: Canvas } | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // Start the download with the list. Filter input takes priority over mounting WebGL.
    let active = true;
    void import('./MapCanvasLayer').then(
      (module) => {
        if (!active) return;
        startTransition(() => setCanvas({ Component: module.default }));
        // Prepare the first pin tap while the basemap tiles arrive.
        loadMapSheetDetail();
      },
      (reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason : new Error(String(reason)));
      }
    );
    return () => { active = false; };
  }, []);

  if (error) throw error;
  if (!canvas) return (
    <div
      className={styles.mapLoading}
      aria-hidden="true"
      onClick={props.onMapClick}
    />
  );
  return <canvas.Component {...props} />;
}

import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import type { MapRef } from 'react-map-gl/maplibre';
import type { FittableMap } from './cameraFit';
import type { InitialCamera } from './useMapCamera';

export interface NavigationMap extends FittableMap {
  resize(): unknown;
  flyTo(options: Parameters<MapRef['flyTo']>[0], eventData?: object): unknown;
}

type SurfaceCamera = InitialCamera & { viewportHeight: number };

/** Keep the geographic center at the same screen position when a phone sheet
 * changes the height of the canvas during recovery. */
export function transferPadding(camera: SurfaceCamera, height: number) {
  const { padding, viewportHeight } = camera;
  if (!height || !viewportHeight || viewportHeight === height) return padding;
  const offset = viewportHeight - height + (padding.top ?? 0) - (padding.bottom ?? 0);
  const clipped = Math.min(height - 1, Math.max(1 - height, offset));
  return { ...padding, top: Math.max(0, clipped), bottom: Math.max(0, -clipped) };
}

/** The overview owns its camera until the user asks for street detail. */
export function useDetailMap(mapRef: RefObject<MapRef | null>) {
  const overviewCamera = useRef<SurfaceCamera | null>(null);
  const afterGesture = useRef<(transfer: () => void) => void>(transfer => transfer());
  const navigationRef = useRef<NavigationMap | null>(null);
  const pending = useRef<((map: NavigationMap) => void) | null>(null);
  const [requested, setRequested] = useState(false);
  const open = useCallback(() => setRequested(true), []);
  const run = useCallback((action: (map: NavigationMap) => void) => {
    pending.current = null;
    if (navigationRef.current) action(navigationRef.current);
    else {
      pending.current = action;
      open();
    }
  }, [open]);
  const ready = useCallback((map: NavigationMap | null = mapRef.current) => {
    navigationRef.current = map;
    if (!map) return;
    const action = pending.current;
    pending.current = null;
    action?.(map);
  }, [mapRef]);
  return useMemo(() => ({ overviewCamera, navigationRef, afterGesture, requested, open, run, ready }), [requested, open, run, ready]);
}

export type DetailMap = ReturnType<typeof useDetailMap>;
export interface MapMove {
  viewState: { longitude: number; latitude: number };
  originalEvent?: unknown;
}

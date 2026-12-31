'use client';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Marker, type MapRef, type MarkerInstance } from 'react-map-gl/maplibre';
import { spacePins } from './pinSpacing';

function presentational(marker: MarkerInstance | null) {
  const element = marker?.getElement();
  if (!element) return;
  element.setAttribute('role', 'presentation');
  element.removeAttribute('aria-label');
  element.removeAttribute('tabindex');
}

// A flat camera scales every offset by the same factor. Only a change
// of bearing or perspective needs a projection for each individual pin.
export default function MapPinPlane({ mapRef, origin, children }: {
  mapRef: RefObject<MapRef | null>;
  origin: { lng: number; lat: number };
  children: ReactNode;
}) {
  const plane = useRef<HTMLDivElement>(null);
  const { lng, lat } = origin;
  // A new batch or culling at moveend can replace children while leaving
  // the existing pins at exactly the same offsets in the flat plane.
  const projection = useRef<{
    lng: number; lat: number; bearing: number; zoom: number;
    positions: WeakMap<HTMLElement, { position: [number, number]; x: number; y: number }>;
  } | null>(null);
  useLayoutEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !plane.current) return;
    const pins = Array.from(plane.current.children, child => {
      const element = child as HTMLElement;
      return { element, position: [Number(element.dataset.lng), Number(element.dataset.lat)] as [number, number] };
    });
    const host = plane.current;
    const positionPins = (refresh: boolean) => {
      const zoom = map.getZoom();
      const bearing = map.getBearing();
      const flat = map.getPitch() === 0;
      let base = projection.current;
      const reuse = flat && base && base.lng === lng && base.lat === lat && base.bearing === bearing;
      if (!reuse || !base) {
        base = { lng, lat, bearing, zoom, positions: new WeakMap() };
        projection.current = flat ? base : null;
      }
      const scale = 2 ** (zoom - base.zoom);
      if (host.style.getPropertyValue('--pin-distance') !== String(scale)) {
        host.style.setProperty('--pin-distance', String(scale));
      }
      if (reuse && !refresh) return;
      let anchor;
      const layout = [];
      for (const { element, position } of pins) {
        let point = base.positions.get(element);
        if (!point || point.position[0] !== position[0] || point.position[1] !== position[1]) {
          anchor ??= map.project([lng, lat]);
          const { x, y } = map.project(position);
          point = { position, x: (x - anchor.x) / scale, y: (y - anchor.y) / scale };
          element.style.transform = `translate(calc(${point.x}px * var(--pin-distance)), calc(${point.y}px * var(--pin-distance)))`;
          if (flat) base.positions.set(element, point);
        }
        if (refresh) layout.push({ button: element.firstElementChild as HTMLElement, x: point.x * scale, y: point.y * scale });
      }
      if (refresh) spacePins(layout, zoom);
    };
    positionPins(true);
    let spacedAt = map.getZoom();
    let bearing = map.getBearing();
    let pitched = map.getPitch() !== 0;
    const spread = () => {
      // A flat pan changes no pairwise distance. A change to the set of
      // visible children runs this layout effect separately.
      if (!pitched && !map.getPitch() && spacedAt === map.getZoom() && bearing === map.getBearing()) return;
      positionPins(true);
      spacedAt = map.getZoom();
      bearing = map.getBearing();
      pitched = map.getPitch() !== 0;
    };
    const move = () => positionPins(false);
    map.on('move', move);
    map.on('moveend', spread);
    return () => {
      map.off('move', move);
      map.off('moveend', spread);
    };
  }, [mapRef, lng, lat, children]);

  return (
    <Marker ref={presentational} longitude={lng} latitude={lat} anchor="top-left"
      subpixelPositioning style={{ zIndex: 5 }}>
      <div ref={plane} data-pin-pane="">{children}</div>
    </Marker>
  );
}

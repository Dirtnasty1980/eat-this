'use client';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Marker, type MapRef, type MarkerInstance } from 'react-map-gl/maplibre';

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
  useLayoutEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !plane.current) return;
    const pins = Array.from(plane.current.children, child => {
      const element = child as HTMLElement;
      return { element, position: [Number(element.dataset.lng), Number(element.dataset.lat)] as [number, number] };
    });
    const host = plane.current;
    let flat = false;
    let baseZoom: number;
    let zoom: number;
    let bearing: number;
    const positionPins = () => {
      const nextZoom = map.getZoom();
      const nextBearing = map.getBearing();
      const nextFlat = map.getPitch() === 0;
      if (flat && nextFlat && bearing === nextBearing) {
        if (zoom !== nextZoom) {
          zoom = nextZoom;
          host.style.setProperty('--pin-distance', String(2 ** (nextZoom - baseZoom)));
        }
        return;
      }
      baseZoom = nextZoom;
      host.style.setProperty('--pin-distance', '1');
      zoom = nextZoom;
      bearing = nextBearing;
      flat = nextFlat;
      const anchor = map.project([lng, lat]);
      for (const { element, position } of pins) {
        const { x, y } = map.project(position);
        element.style.transform = `translate(calc(${x - anchor.x}px * var(--pin-distance)), calc(${y - anchor.y}px * var(--pin-distance)))`;
      }
    };
    positionPins();
    map.on('move', positionPins);
    return () => { map.off('move', positionPins); };
  }, [mapRef, lng, lat, children]);

  return (
    <Marker ref={presentational} longitude={lng} latitude={lat} anchor="top-left"
      subpixelPositioning style={{ zIndex: 5 }}>
      <div ref={plane} data-pin-pane="">{children}</div>
    </Marker>
  );
}

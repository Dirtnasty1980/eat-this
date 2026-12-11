'use client';
import { useCallback } from 'react';
import { Marker, type MarkerInstance } from 'react-map-gl/maplibre';

interface MarkerButtonProps {
  lat: number;
  lng: number;
  /** Pins hang above their coordinate, dots sit on it. */
  anchor: 'bottom' | 'center';
  /** Classes for the MapLibre wrapper — the stacking band lives here. */
  rootClassName: string;
  /** Classes for the control itself. */
  className: string;
  label: string;
  pressed?: boolean;
  tabStop?: boolean;
  onActivate: () => void;
  onIntent: () => void;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * One MapLibre marker whose content is a single accessible control, the shell
 * every marker in this folder is built from. MapLibre fights React on two
 * points:
 *
 * - MapLibre stamps `role="button"` + `aria-label="Map marker"` on its own
 *    wrapper (in `Marker.addTo`, after React has mounted the inner control),
 *    so each pin would announce as two nested buttons with the outer one
 *    namelessly generic. The wrapper is demoted to presentation and the inner
 *    control carries the real name, focus ring and Enter/Space handling.
 * - A tap on a marker must not also register as a tap on the map, which
 *    would close the sheet the tap just opened.
 */
export default function MarkerButton({
  lat,
  lng,
  anchor,
  rootClassName,
  className,
  label,
  pressed,
  tabStop = true,
  onActivate,
  onIntent,
  style,
  children,
}: MarkerButtonProps) {
  const demoteWrapper = useCallback((marker: MarkerInstance | null) => {
    const el = marker?.getElement();
    if (!el) return;
    el.setAttribute('role', 'presentation');
    el.removeAttribute('aria-label');
    el.removeAttribute('tabindex');
  }, []);

  return (
    <Marker
      ref={demoteWrapper}
      longitude={lng}
      latitude={lat}
      anchor={anchor}
      className={rootClassName}
      onClick={(e) => {
        e.originalEvent.stopPropagation();
        onActivate();
      }}
    >
      <div
        role="button"
        tabIndex={tabStop ? 0 : -1}
        data-spot-pin=""
        onPointerEnter={onIntent}
        onPointerDown={onIntent}
        onFocus={onIntent}
        aria-label={label}
        aria-pressed={pressed}
        className={className}
        style={style}
        onKeyDown={(event) => {
          const direction = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1
            : ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 0;
          if (direction) {
            const group = event.currentTarget.closest('[data-map-canvas]');
            if (!group) return;
            const pins = Array.from(group.querySelectorAll<HTMLElement>('[data-spot-pin]'));
            const index = pins.indexOf(event.currentTarget);
            event.preventDefault();
            event.stopPropagation();
            pins[(index + direction + pins.length) % pins.length]?.focus({ preventScroll: true });
            return;
          }
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          onActivate();
        }}
      >
        {children}
      </div>
    </Marker>
  );
}

'use client';
import { openingPosition } from '@/lib/map/cityOverview';
import { movePinFocus } from './pinFocus';

interface MarkerButtonProps {
  lat: number;
  lng: number;
  /** The stacking order belongs to the outer element. */
  rootClassName: string;
  /** Classes for the control itself. */
  className: string;
  spotId: string;
  label: string;
  pressed?: boolean;
  tabStop?: boolean;
  onActivate: () => void;
  onIntent: () => void;
  children: React.ReactNode;
}

export default function MarkerButton({
  lat,
  lng,
  rootClassName,
  className,
  spotId,
  label,
  pressed,
  tabStop = true,
  onActivate,
  onIntent,
  children,
}: MarkerButtonProps) {
  return (
    <div
      role="presentation"
      data-lng={lng}
      data-lat={lat}
      className={rootClassName}
      style={{ '--pin-order': Math.round(openingPosition({ lng, lat }).y * 1000) } as React.CSSProperties}
    >
      <div
        role="button"
        tabIndex={tabStop ? 0 : -1}
        data-spot-pin={spotId}
        onClick={(event) => {
          event.stopPropagation();
          onActivate();
        }}
        onPointerEnter={onIntent}
        onPointerDown={onIntent}
        onFocus={onIntent}
        aria-label={label}
        aria-pressed={pressed}
        className={className}
        onKeyDown={(event) => {
          movePinFocus(event.currentTarget, event);
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          onActivate();
        }}
      >
        {children}
      </div>
    </div>
  );
}

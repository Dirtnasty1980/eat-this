'use client';
import { memo } from 'react';
import type { MapRestaurant } from '@/lib/types';
import MarkerButton from './MarkerButton';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import styles from './MapMarkers.module.css';

import { SPOT_MARKER, SPOT_MARKER_SIZES, SPOT_MARKER_SOURCES } from '@/lib/map/spotMarker';

interface RestaurantMarkerProps {
  restaurant: MapRestaurant;
  isSelected: boolean;
  tabStop?: boolean;
  onClick: (restaurant: MapRestaurant) => void;
  /** Milliseconds to hold this pin back during the first-load drop-in, or
   *  `null` outside that window — a pin that mounts later (filter change)
   *  must appear without motion. */
  enterDelayMs?: number | null;
}

function RestaurantMarker({
  restaurant,
  isSelected,
  tabStop,
  onClick,
  enterDelayMs = null,
}: RestaurantMarkerProps) {
  return (
    <MarkerButton
      lat={restaurant.lat}
      lng={restaurant.lng}
      anchor="bottom"
      rootClassName={[
        styles.markerRoot,
        styles.markerRootFree,
        isSelected && styles.markerRootActive,
      ]
        .filter(Boolean)
        .join(' ')}
      className={[
        styles.pinLogo,
        isSelected && styles.pinLogoActive,
        restaurant.mustEatCount > 0 && styles.pinLogoHasMust,
        enterDelayMs !== null && styles.pinLogoEnter,
      ]
        .filter(Boolean)
        .join(' ')}
      spotId={restaurant._id}
      label={restaurant.name}
      pressed={isSelected}
      tabStop={tabStop}
      onIntent={loadMapSheetDetail}
      onActivate={() => onClick(restaurant)}
      style={
        enterDelayMs !== null
          ? ({ '--pin-enter-delay': `${enterDelayMs}ms` } as React.CSSProperties)
          : undefined
      }
    >
      <img className={styles.pinLogoArt} src={SPOT_MARKER} srcSet={SPOT_MARKER_SOURCES} sizes={isSelected ? '67px' : SPOT_MARKER_SIZES} alt="" width={228} height={254} draggable={false} />
      <span className={styles.spotName} data-spot-name="" aria-hidden="true">{restaurant.name}</span>
    </MarkerButton>
  );
}

// Custom comparator: panning the map should not re-render markers whose
// underlying restaurant + selected-state are unchanged. onClick is a stable
// callback in the parent (useCallback) — included anyway for safety.
export default memo(
  RestaurantMarker,
  (prev, next) =>
    prev.restaurant === next.restaurant &&
    prev.tabStop === next.tabStop &&
    prev.isSelected === next.isSelected &&
    prev.onClick === next.onClick &&
    // A completed CSS animation has no fill. Dropping the entry flag should
    // not force every mounted marker to commit again in the same frame.
    (next.enterDelayMs === null || prev.enterDelayMs === next.enterDelayMs)
);

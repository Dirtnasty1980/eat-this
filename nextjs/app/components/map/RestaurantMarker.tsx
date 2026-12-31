'use client';
import { memo } from 'react';
import type { MapRestaurant } from '@/lib/types';
import MarkerButton from './MarkerButton';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import styles from './MapMarkers.module.css';

import { SPOT_MARKER, SPOT_MARKER_SIZES, SPOT_MARKER_SOURCES } from '@/lib/map/spotMarker';

interface RestaurantMarkerProps {
  restaurant: MapRestaurant;
  savedLabel?: string;
  isSelected: boolean;
  tabStop?: boolean;
  onClick: (restaurant: MapRestaurant) => void;
}

function RestaurantMarker({
  restaurant,
  savedLabel,
  isSelected,
  tabStop,
  onClick,
}: RestaurantMarkerProps) {
  return (
    <MarkerButton
      lat={restaurant.lat}
      lng={restaurant.lng}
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
      ]
        .filter(Boolean)
        .join(' ')}
      spotId={restaurant._id}
      label={savedLabel ? `${restaurant.name}, ${savedLabel}` : restaurant.name}
      pressed={isSelected}
      tabStop={tabStop}
      onIntent={loadMapSheetDetail}
      onActivate={() => onClick(restaurant)}
    >
      <img className={styles.pinLogoArt} src={SPOT_MARKER} srcSet={SPOT_MARKER_SOURCES} sizes={isSelected ? '67px' : SPOT_MARKER_SIZES} alt="" width={228} height={254} draggable={false} />
      {savedLabel && <span data-pin-heart="" aria-hidden="true">♥</span>}
    </MarkerButton>
  );
}

export default memo(RestaurantMarker);

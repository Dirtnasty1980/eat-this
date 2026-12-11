'use client';

import type { ComponentProps } from 'react';
import MapIntentLink from './MapIntentLink';
import { beginSpotTransition } from '@/lib/spotTransition';

/** Native localized navigation; the destination may make a subtle settling motion. */
export default function SpotLink({ children, ...props }: ComponentProps<typeof MapIntentLink>) {
  return (
    <MapIntentLink {...props} onClick={(event) => {
      props.onClick?.(event);
      beginSpotTransition(event);
    }}>
      {children}
    </MapIntentLink>
  );
}

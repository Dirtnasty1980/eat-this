'use client';

import { lazy, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from '@/i18n/navigation';
import { loadMapSection, preloadMapSurface } from './map/preloadMapSurface';
import { afterOpeningPaint } from './map/afterOpeningPaint';
import './SiteNav.module.css';
import './BurgerDrawer.module.css';
import './ThemeSwitch.module.css';
// Bundle the overlay with the shell so the dynamic frame needs no separate stylesheet.
import './LoginModalOverlay.module.css';

const Chrome = dynamic(() => import('./SiteChromeFrame'));
const MapChrome = lazy(async () => {
  if (typeof window !== 'undefined') {
    await new Promise<void>(resolve => afterOpeningPaint(reason => {
      // If the safety timer fires while the GPU is still painting, start the
      // providers. The map then loads its own controller without a burst of
      // speculative downloads. Explicit input warms both immediately.
      if (reason !== 'timeout') {
        void loadMapSection().catch(() => {});
        void preloadMapSurface();
      }
      resolve();
    }));
  }
  return import('./SiteChromeFrame');
});

export default function SpaChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Keep the same providers (including auth and location) across SPA navigation.
  const [mapLanding] = useState(() => pathname === '/map' || pathname === '/map/');
  const Frame = mapLanding ? MapChrome : Chrome;
  return <Frame appPages>{children}</Frame>;
}

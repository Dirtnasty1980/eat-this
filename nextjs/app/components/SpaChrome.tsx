'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import SiteChromeFrame from './SiteChromeFrame';

// Chrome also fetches the installation icon when it reads the manifest.
const subscribe = () => () => {};
function InstallManifest() {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? <link rel="manifest" href="/manifest.json" /> : null;
}

export default function SpaChrome({ children }: { children: ReactNode }) {
  return <>
    <InstallManifest />
    <SiteChromeFrame appPages>{children}</SiteChromeFrame>
  </>;
}

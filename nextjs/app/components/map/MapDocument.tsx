'use client';
import { lazy, Suspense, useEffect, type ComponentProps } from 'react';
import dynamic from 'next/dynamic';
// These styles apply to the server-rendered opening, including when JavaScript
// is disabled. The controller and its gesture handlers load independently.
import './MapOverview.module.css';
import './MapMarkers.module.css';
import './MapListEmpty.module.css';
import './RestaurantList.module.css';
import './SpotFacts.module.css';
import './RestaurantHero.module.css';
import './RestaurantPanel.module.css';
import './MapFilters.module.css';
import './MapIntro.module.css';
import './MapControls.module.css';
import './MapLayout.module.css';
import './MapSheet.module.css';
import { InitialMapDetail } from './InitialMapDetail';
import type MapSection from '../MapSection';
import { currentTheme } from '@/lib/theme';
import { loadBasemapStyle } from './basemapStyle';
import { shouldPreparePhoneStreets } from '@/lib/map/canWarmMap';
import { loadStreetLayer, releaseStreetWorkers, warmStreetRenderer, warmPhoneTiles } from './loadStreetLayer';
import { isSheetViewport } from '@/lib/map/viewport';
import { warmStreetSource } from '@/lib/map/streetSource';
import { preloadMapSurface, warmMapAfterLoad } from './preloadMapSurface';
import { afterOpeningPaint } from './afterOpeningPaint';

// The native search and pins are ready while the controller loads.
async function loadController() {
  if (typeof window !== 'undefined') {
    await new Promise<void>(resolve => afterOpeningPaint(() => resolve()));
    // The runtime is ready. Warm Leaflet in parallel with the remaining
    // controls, without making search or menu hydration wait for it.
    void preloadMapSurface();
    if (shouldPreparePhoneStreets()) {
      void warmStreetSource();
      void loadBasemapStyle(currentTheme()).catch(() => {});
      warmStreetRenderer(true);
      if (document.querySelector<HTMLElement>('[data-phone-artwork]')?.offsetWidth) warmPhoneTiles();
    }
  }
  const controller = await import(/* webpackChunkName: "map-controller" */ '../MapSection');
  if (typeof document !== 'undefined') {
    // Let an active tap finish on the same DOM nodes, even if the controller
    // finished downloading while the visitor was typing or touching a result.
    const input = document.querySelector<HTMLInputElement & { settleSearch?: () => Promise<void> }>('input[name="map-search"]');
    await input?.settleSearch?.();
  }
  return controller;
}

const MapController = lazy(loadController);

// Keep the server-rendered detail in place until its handlers are ready.
// A nested lazy boundary can replace an already visible card with the title.
function detailController(withCard: boolean) {
  return lazy(async () => {
    const [{ default: Controller }, sheet, card] = await Promise.all([
      loadController(),
      import('./MapSheetDetail').catch(() => null),
      withCard ? import('./MustEatDetail').catch(() => null) : null,
    ]);
    const detail = sheet ? { Sheet: sheet.default, Card: card?.default } : null;
    return {
      default: function DetailController(props: ComponentProps<typeof MapSection>) {
        return <InitialMapDetail.Provider value={detail}>
          <Controller {...props} />
        </InitialMapDetail.Provider>;
      },
    };
  });
}
const CardController = detailController(true);
const SpotController = detailController(false);

// Each dynamic boundary exposes one bundle to Next's preload scanner.
// Deep links need their detail styles in the server HTML, even without JS.
const StreetResources = dynamic(async () => {
  await import('./MapCanvasLayer').catch(() => {});
  return () => null;
});
const SheetResources = dynamic(async () => {
  await import('./MapSheetDetail').catch(() => {});
  return () => null;
});
const CardResources = dynamic(async () => {
  await import('./MustEatDetail').catch(() => {});
  return () => null;
});

export default function MapDocument(props: ComponentProps<typeof MapSection>) {
  useEffect(() => {
    // Prepare local code and workers in idle time. Desktop keeps the overview
    // until a zoom actually needs a GL context and street tiles.
    const cancel = warmMapAfterLoad(() => {
      if (isSheetViewport() || document.querySelector('.maplibregl-map')) return;
      warmStreetRenderer(true);
      void loadBasemapStyle(currentTheme()).catch(() => {});
      void loadStreetLayer().catch(() => {});
    }, 350);
    return () => {
      cancel?.();
      releaseStreetWorkers();
    };
  }, []);
  const Controller = props.initialMustEatId ? CardController : props.initialRestaurantSlug ? SpotController : MapController;
  return <>
    <Controller {...props} />
    {(props.initialRestaurantSlug || props.initialMustEatId) && <Suspense fallback={null}>
      <StreetResources />
      <SheetResources />
      {props.initialMustEatId && <CardResources />}
    </Suspense>}
  </>;
}

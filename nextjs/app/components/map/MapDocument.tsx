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
import { PHONE_MEDIA } from '@/lib/map/cityOverview';
import { currentTheme } from '@/lib/theme';
import { loadBasemapStyle } from './basemapStyle';
import { prepareStreetSupport, shouldPreparePhoneStreets } from '@/lib/map/canWarmMap';
import { releaseStreetWorkers, warmStreetRenderer, warmPhoneTiles } from './loadStreetLayer';
import { warmStreetSource } from '@/lib/map/streetSource';
import { preloadMapSurface } from './preloadMapSurface';
import { hasMapViewParams } from '@/lib/map/mapFilterParams';
import { afterOpeningPaint } from './afterOpeningPaint';

async function prepareMapSurface() {
  if (typeof window === 'undefined') return;
  // The opening plane handles input while the phone prepares streets.
  const phone = shouldPreparePhoneStreets() && await prepareStreetSupport() && shouldPreparePhoneStreets();
  if (!phone || hasMapViewParams(window.location.search)) void preloadMapSurface();
  if (phone) {
    void warmStreetSource();
    void loadBasemapStyle(currentTheme()).catch(() => {});
    warmStreetRenderer(true);
    if (matchMedia(PHONE_MEDIA).matches && document.querySelector('[data-phone-artwork]')) warmPhoneTiles();
  }
}

// The native search and pins are ready while the controller loads.
async function loadController() {
  if (typeof window !== 'undefined' && !shouldPreparePhoneStreets()) {
    await new Promise<void>(resolve => afterOpeningPaint(() => resolve()));
  }
  const [controller] = await Promise.all([
    import(/* webpackChunkName: "map-controller" */ '../MapSection'),
    prepareMapSurface(),
  ]);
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
  // Desktop starts the street renderer on zoom. Phones prepare it in loadController.
  useEffect(() => releaseStreetWorkers, []);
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

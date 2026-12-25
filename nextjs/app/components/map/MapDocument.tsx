'use client';
import { lazy, Suspense, type ComponentProps } from 'react';
import dynamic from 'next/dynamic';
// These styles apply to the server-rendered opening, including when JavaScript
// is disabled. The controller and its gesture handlers load independently.
import './MapOverview.module.css';
import './MapMarkers.module.css';
import './MapListEmpty.module.css';
import './RestaurantList.module.css';
import './RestaurantHero.module.css';
import './MapFilters.module.css';
import './MapIntro.module.css';
import './MapControls.module.css';
import './MapLayout.module.css';
import './MapSheet.module.css';
import './MapSheetDetail.module.css';
import './MustEatDetail.module.css';
import './RestaurantDetail.module.css';
import { InitialMapDetail } from './InitialMapDetail';
import type MapSection from '../MapSection';
import { preloadMapSurface } from './preloadMapSurface';
import { afterOpeningPaint } from './afterOpeningPaint';

// The native search and pins are ready while the controller loads.
async function loadController() {
  if (typeof window !== 'undefined') {
    await new Promise<void>(resolve => afterOpeningPaint(() => resolve()));
    // The runtime is ready. Warm Leaflet in parallel with the remaining
    // controls, without making search or menu hydration wait for it.
    void preloadMapSurface();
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

// Only a validated detail URL needs street code on first paint. Rendering this
// resource boundary lets Next emit the hashed script hints into the document.
const StreetResources = dynamic(async () => {
  await import('./MapCanvasLayer').catch(() => {});
  return () => null;
});

export default function MapDocument(props: ComponentProps<typeof MapSection>) {
  const Controller = props.initialMustEatId ? CardController : props.initialRestaurantSlug ? SpotController : MapController;
  return <>
    <Controller {...props} />
    {(props.initialRestaurantSlug || props.initialMustEatId) && <Suspense fallback={null}><StreetResources /></Suspense>}
  </>;
}

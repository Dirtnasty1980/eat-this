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
import type MapSection from '../MapSection';
import { loadMapSection, preloadMapSurface } from './preloadMapSurface';
import { afterOpeningPaint } from './afterOpeningPaint';

// Keep the server-rendered controls and native spot links on screen while the
// browser prepares the controller. An input event also wakes a pending mount.
const MapController = lazy(async () => {
  if (typeof window !== 'undefined') {
    await new Promise<void>(resolve => afterOpeningPaint(() => resolve()));
    void preloadMapSurface();
  }
  return loadMapSection();
});

// Only a validated spot URL needs street code on first paint. Rendering this
// resource boundary lets Next emit the hashed script hints into the document.
const StreetResources = dynamic(async () => {
  await import('./MapCanvasLayer').catch(() => {});
  return () => null;
});

export default function MapDocument(props: ComponentProps<typeof MapSection>) {
  return <>
    <MapController {...props} />
    {props.initialRestaurantSlug && <Suspense fallback={null}><StreetResources /></Suspense>}
  </>;
}

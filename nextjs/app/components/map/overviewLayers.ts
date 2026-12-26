import * as L from 'leaflet';
import { openingPosition, OVERVIEW_GRID } from '@/lib/map/cityOverview';
import styles from './MapOverview.module.css';

/** Percentages on the same geographic grid as the opening tiles. A pinch
 * changes the grid rectangle once per frame, leaving the controls at their
 * native size. Leaflet's parent pane already handles panning and inertia. */
export function createOverviewLayers(map: L.Map) {
  const plane = L.DomUtil.create('div', styles.symbols, map.getPanes().markerPane);
  plane.dataset.zoomPlane = '';
  const { x, y, tileSize, columns, rows, zoom } = OVERVIEW_GRID;
  const corner = L.point(x * tileSize, y * tileSize);
  // This fallback covers the same grid as the sharp tiles. Keep the image
  // dimensions fixed so WebKit can reuse its texture when zooming out.
  const backing = document.createElement('img');
  backing.className = 'leaflet-image-layer leaflet-zoom-animated';
  backing.alt = '';
  backing.draggable = false;
  backing.width = columns * tileSize;
  backing.height = rows * tileSize;
  let layoutScale = 1;
  let pinching = false;
  function position(level: number, origin: L.Point) {
    const scale = map.getZoomScale(level, zoom);
    const offset = corner.multiplyBy(scale).subtract(origin);
    const translate = `translate3d(${offset.x}px, ${offset.y}px, 0)`;
    backing.style.transform = `${translate} scale(${scale})`;
    // Keep layout fixed under moving fingers. Once settled, size the plane
    // at its new resolution for crisp text and the next animated zoom.
    if (!pinching) {
      layoutScale = scale;
      plane.style.width = columns * tileSize * scale + 'px';
      plane.style.height = rows * tileSize * scale + 'px';
    }
    const ratio = scale / layoutScale;
    plane.style.transform = `${translate} scale(${ratio})`;
    plane.style.setProperty('--symbol-inverse', String(1 / ratio));
  }
  const sync = (event?: L.LeafletEvent) => {
    pinching = !!event && 'pinch' in event && !!event.pinch;
    // The overlay still receives the fingers, but only the vector
    // renderer needs to move its symbols once its first frame is visible.
    if (pinching && map.getContainer().closest('[data-live-zoom]')) return;
    position(map.getZoom(), map.getPixelOrigin());
  };
  const animate = (event: L.ZoomAnimEvent) => {
    // With zoomSnap disabled a pinch ends at its exact fractional zoom.
    // Leaflet 1.9 still locks touchstart for a 250 ms CSS fallback. Finish
    // this no-op transition once Leaflet has committed the final coordinates.
    if (pinching && !map.options.zoomSnap && event.zoom > map.getMinZoom() && event.zoom < map.getMaxZoom()) {
      const zoom = map as L.Map & { _onZoomTransitionEnd(): void };
      queueMicrotask(() => { if (plane.isConnected) zoom._onZoomTransitionEnd(); });
    }
    const center = map.containerPointToLayerPoint(map.getSize().divideBy(2));
    position(event.zoom, map.project(event.center, event.zoom).subtract(center).round());
  };
  sync();
  map.on('zoom zoomend viewreset', sync);
  map.on('zoomanim', animate);
  return {
    backing,
    addPhoneLabels(opening: HTMLElement) {
      for (const label of opening.querySelectorAll('[data-phone-label]')) {
        plane.prepend(label.cloneNode(true));
      }
    },
    place(element: HTMLElement, lng: number, lat: number) {
      const point = openingPosition({ lng, lat });
      element.style.left = point.x + '%';
      element.style.top = point.y + '%';
      if (element.parentElement !== plane) plane.append(element);
      return point.y;
    },
    remove() {
      map.off('zoom zoomend viewreset', sync);
      map.off('zoomanim', animate);
      backing.onload = null;
      backing.remove();
      plane.remove();
    },
  };
}

export type OverviewLayers = ReturnType<typeof createOverviewLayers>;

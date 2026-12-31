/**
 * The list follows the map.
 *
 * Until the user touches the map, the list is a curated ranking (listOrder) or,
 * with a position fix, the spots around the visitor. From the first drag, pinch
 * or marker tap on, it is the spots around the CENTRE OF THE MAP — the same
 * claim a map app makes: what you see up there is what stands down here.
 *
 * `moveend` fires for every camera change, so this decides which of them may
 * re-anchor the list:
 *
 * - A user gesture (drag, pinch, wheel — MapLibre hands the DOM event along as
 *   `originalEvent`) always does, and switches following on for good.
 * - A programmatic flight only once following is on, and only while the list
 *   is what the sheet shows. The flight INTO a detail is not the user's view
 *   — the camera hands it back on close, and that return is the move that
 *   counts. Before following is on, the auto-locate flight and the filter
 *   fits leave the curated order alone.
 * - Never the flight that closes a detail opened from a list row. It centres
 *   the map on that spot, and sorting around the spot would put it first: the
 *   row the user had scrolled to would jump to the top of the list. The list
 *   comes back as it was, at that row.
 */
export interface ListCenter {
  lat: number;
  lng: number;
  visible?: ReadonlySet<string>;
}

export interface ListSurface {
  getContainer(): HTMLElement;
  project(coords: [number, number]): { x: number; y: number };
}

/** Snapshot at moveend. Projecting the pins also accounts for pitch and rotation.
 * Exclude overscan outside the window and the area occupied by the list. */
export function visibleSpotIds(
  surface: ListSurface,
  spots: readonly { _id: string; lng: number; lat: number }[],
  panel: DOMRect | undefined
) {
  const box = surface.getContainer().getBoundingClientRect();
  const ids = new Set<string>();
  for (const spot of spots) {
    const point = surface.project([spot.lng, spot.lat]);
    const x = box.left + point.x;
    const y = box.top + point.y;
    if (x < Math.max(0, box.left) || y < Math.max(0, box.top) ||
        x >= Math.min(window.innerWidth, box.right) || y >= Math.min(window.innerHeight, box.bottom)) continue;
    if (panel && x >= panel.left && x < panel.right && y >= panel.top && y < panel.bottom) continue;
    ids.add(spot._id);
  }
  return ids;
}

export interface MoveEndContext {
  /** MapLibre attached a DOM event: the user moved the map. */
  userGesture: boolean;
  /** The list already follows the map. */
  following: boolean;
  /** A restaurant or must-eat detail is what the sheet shows. */
  detailOpen: boolean;
  /** The flight that hands a list row back on close (ROW_RETURN_FLIGHT). */
  rowReturn: boolean;
}

export function listFollowsMove({
  userGesture,
  following,
  detailOpen,
  rowReturn,
}: MoveEndContext): boolean {
  if (userGesture) return true;
  return following && !detailOpen && !rowReturn;
}

/** MapLibre event data for the close flight back to a list row: it rides on
 *  that flight's own `moveend`, also when another flight interrupts it. */
export const ROW_RETURN_FLIGHT = { listRowReturn: true } as const;

export function isRowReturnFlight(event: object): boolean {
  return 'listRowReturn' in event && event.listRowReturn === true;
}

/** Two centres a hair apart are the same centre — MapLibre reports the last
 *  flight frame with float noise, and a re-sort costs a list render. */
export function sameCenter(a: ListCenter | null, b: ListCenter): boolean {
  if (!a || a.visible?.size !== b.visible?.size) return false;
  if (a.visible) for (const id of a.visible) if (!b.visible?.has(id)) return false;
  return Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;
}

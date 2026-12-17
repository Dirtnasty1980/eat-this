/**
 * The phone sheet's three stops, mirroring Google Maps' bottom sheet.
 *
 * Both phone views are window-scrolled in-flow documents (see
 * useHandleScrollDrag for why), so a "stop" is nothing but a scroll offset.
 * Each stop is defined by how much MAP is left uncovered there, which keeps the
 * two views comparable even though their map layers differ:
 *
 * - list:   the map is a fixed 100lvh layer and the list slides over it.
 * - detail: the same map; the detail sheet rests lower over it
 *           (--frame-edge, MapLayout.module.css), so its stops differ.
 *
 * The grip does not snap to them: it leaves the sheet wherever it is let go
 * (useHandleScrollDrag). The first and last stop are its bounds and the targets
 * of a tap on it; the middle one is where filters and the camera put the list.
 */

/* Map left uncovered at each stop, in dvh. Index order: map, split, sheet. */
const LIST_MAP_DVH = [72, 50, 0];
const DETAIL_MAP_DVH = [50, 27, 0];

/** List rest state: 100dvh − 72dvh of map ⇒ this much list is visible. */
export const LIST_REST_VISIBLE_DVH = 100 - LIST_MAP_DVH[0];
/** Total height of the detail's map strip — its widest stop. */
export const DETAIL_PEEK_DVH = DETAIL_MAP_DVH[0];

/** Filters leave half the phone plus a 16px gutter for the map, including short screens. */
export function phoneListMidVisiblePx(viewportHeight: number): number {
  return Math.min(440, Math.max(0, Math.round(viewportHeight / 2) - 16));
}

/**
 * Scroll offsets of the three stops, largest map first.
 *
 * The map shrinks as the document scrolls, so a stop's offset is simply how
 * far the map has to travel from its resting size down to that stop's size.
 */
export function snapOffsets(
  view: 'list' | 'detail',
  viewportH: number,
  /**
   * Measured top edge of the sheet (measureSheetTop), preferred over the dvh
   * estimate.
   */
  sheetTopPx?: number
): number[] {
  const map = view === 'list' ? LIST_MAP_DVH : DETAIL_MAP_DVH;
  const rest = map[0];
  const full = sheetTopPx ?? Math.round((rest / 100) * viewportH);
  return map.map((dvh) => Math.round((1 - dvh / rest) * full));
}

/**
 * Document offset of the sheet's top edge — exactly how far to scroll for it
 * to sit flush with the viewport top, i.e. the LAST stop.
 *
 * Measured rather than derived: on iOS the CSS sizes the map in `dvh` while JS
 * reads `window.innerHeight`, and the two disagree while the URL bar collapses.
 * Deriving the stop from the dvh estimate stranded the sheet roughly a
 * safe-area below the top.
 */
export function measureSheetTop(): number | undefined {
  const sheet = document.querySelector('[data-map-sheet]');
  if (!sheet) return undefined;
  return Math.round(sheet.getBoundingClientRect().top + window.scrollY);
}

/** What the phone list does with its scroll position when a detail closes. */
type ListReturn = 'restore' | 'toList' | 'toMap' | 'stay';

/** Where a detail was opened from — decides where closing it lands. */
export type DetailOrigin = 'list' | 'map' | 'search';

/**
 * Where the phone list lands when a detail hands the view back.
 *
 * Both phone views are window-scrolled documents, so "which view you get back"
 * is nothing but a scroll offset — and closing a detail leaves the window
 * wherever the article happened to be, which in list geometry is the MAP stop.
 *
 * - `restore`: a remembered position means the detail was opened from the list.
 *   Put the user back on the row they left; that is the only place they expect.
 * - `toMap`: the detail was opened from a marker on the map. The map is where
 *   the user was, so the map is where closing puts them back — list peeking at
 *   the bottom, camera where they left it.
 * - `toList`: no remembered position and not a marker tap means a deep link.
 *   Leaving the scroll alone would drop the user on the bare map — from a
 *   button that says "Liste". Scroll to the TOP of the list — not to the
 *   spot's row, which was never on screen and, aimed at, would leave the
 *   visitor deep in the list with everything else above them.
 * - `stay`: not a return from a detail at all (first paint of the map, a filter
 *   change). Nothing here may move the list.
 *
 * Deliberately the same answer for every way out of a detail — the X, a
 * swipe-down dismiss and the back gesture all land in the same place, because
 * the detail is a place you leave TO somewhere, not a step you undo.
 */
export function resolveListReturn(
  rememberedY: number,
  cameFromDetail: boolean,
  origin: DetailOrigin = 'list',
  hasRow = false
): ListReturn {
  if (!cameFromDetail) return 'stay';
  if (origin === 'map') return 'toMap';
  if (origin === 'search') return 'restore';
  return hasRow || rememberedY > 0 ? 'restore' : 'toList';
}

/** Fallback placement for a row after the viewport changes or when its
 * original position could not be measured. */
export function rowRevealOffset(
  rowTopDoc: number,
  viewportH: number,
  minY: number,
  rememberedTop?: number | null
): number {
  return Math.max(0, minY, Math.round(rowTopDoc - rowRevealTop(viewportH, rememberedTop)));
}

/* Upper bound for where a returning row may sit: its top at 62% of the height
   leaves the whole card on screen. A row tapped at the very bottom edge would
   otherwise come back at the very bottom edge — technically "where you left
   it", but it reads as the list having lost your place. */
export const ROW_RETURN_MAX_TOP_RATIO = 0.62;
/* Where a row lands when nothing is remembered: a little above the middle. */
const ROW_REVEAL_TOP_RATIO = 0.38;

/**
 * How far from the top of the viewport (or the panel's port) the returning row
 * should sit. A remembered offset — the row's own position when it was tapped —
 * wins, clamped so the row is always fully on screen; without one the row
 * lands a little above the middle.
 */
export function rowRevealTop(viewportH: number, rememberedTop?: number | null): number {
  if (rememberedTop == null || !Number.isFinite(rememberedTop)) {
    return viewportH * ROW_REVEAL_TOP_RATIO;
  }
  return Math.min(Math.max(0, rememberedTop), viewportH * ROW_RETURN_MAX_TOP_RATIO);
}

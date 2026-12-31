import { MIN_FIT_SPACE_PX, PIN_LIST_GAP, PIN_SAFE_TOP } from './cameraFit';
import { safeAreaInsetTop } from './safeArea';
import { phoneListMidVisiblePx } from './phoneSheetSnaps';
import { isLandscapePanelViewport, isPhoneViewport } from './viewport';

// Measure the actual row because names, metadata and the filter bar can wrap.
export function phoneSearchHeight(sheet: Element): number {
  const row = sheet.querySelector('[data-list-row]');
  const first = row ?? sheet.querySelector('[data-sheet-content] [role="status"]');
  const mid = phoneListMidVisiblePx(window.innerHeight);
  if (!first) return mid;
  const height = first.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top;
  // With no pins to fit, give the reset button extra room on short phones.
  const mapHeight = row && !row.hasAttribute('data-recommendation')
    ? Math.max(window.innerHeight * 0.35, MIN_FIT_SPACE_PX + PIN_SAFE_TOP + PIN_LIST_GAP + safeAreaInsetTop())
    : window.innerHeight * 0.25;
  const available = Math.max(0, Math.floor(window.innerHeight - mapHeight));
  // An early result can gain a line of facts when the display font arrives.
  const gap = row?.closest('[data-first-results]') ? 22 : 12;
  return Math.min(available, Math.max(mid, Math.ceil(height) + gap));
}

export function revealPhoneSearch(sheet: Element | null) {
  if (!sheet || !isPhoneViewport() || isLandscapePanelViewport()) return;
  const top = window.scrollY + sheet.getBoundingClientRect().top;
  window.scrollTo({ top: Math.round(top + phoneSearchHeight(sheet) - window.innerHeight), behavior: 'instant' });
}

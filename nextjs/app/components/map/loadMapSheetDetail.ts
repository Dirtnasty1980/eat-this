/** Warm the detail UI without making a speculative download failure fatal.
 * The dynamic component retries the import when the visitor opens a spot. */
export function loadMapSheetDetail() {
  void import('./MapSheetDetail').catch(() => {});
}

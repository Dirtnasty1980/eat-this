import { PHONE_MEDIA } from '../lib/map/cityOverview';
import { hasMapViewParams } from '../lib/map/mapFilterParams';
import { bestRecovery } from '../lib/map/filterRecovery';
import { filterOptionName } from '../lib/map/searchPresentation';
import { connectOpeningSearch } from '../lib/map/openingSearch';

const filteredUrl = hasMapViewParams(location.search);

// Deep links render selected filters before their React handlers are ready.
{
  const actions = [
    'button[name="chip"][value="open"]',
    ...(filteredUrl ? ['[data-filter-chip-row] button[type="button"]', '[data-reset-filters]', '[data-clear-saved]'] : []),
    ...(new URLSearchParams(location.search).has('q') ? ['[data-sheet-handle]', '[data-alternatives] button'] : []),
  ].join(',');
  function rememberAction(event) {
    const bar = document.querySelector('[data-filter-chip-row]');
    if (bar?.hasController) {
      window.removeEventListener('click', rememberAction, true);
      return;
    }
    const button = event.target.closest?.(actions);
    if (!bar || !button) return;
    event.preventDefault();
    event.stopPropagation();
    bar.pendingAction = button;
  }
  window.addEventListener('click', rememberAction, true);
}

// The server-rendered plane is already a geographic projection. Move that same
// plane until the interactive renderer can take over, including mid-download.
(() => {
  function connect() {
    const plane = document.querySelector('[data-opening-plane]');
    const surface = plane?.parentElement;
    if (!surface || plane.controlled || !plane.querySelector('[data-opening-pin]') || plane.takeCamera) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const fingers = new Map();
    plane.dataset.inputReady = '';
    const pending = new Map();
    const extra = plane.querySelector('[data-first-pins]');
    const template = plane.querySelector('[data-opening-pin]');
    // A pin must extend at least 24px past the map edges to be a
    // usable target. Keep its layout so a pan can bring it back into view.
    const edges = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.toggleAttribute('data-clipped', !entry.isIntersecting);
    }, {root: plane.closest('[data-map-canvas]'), rootMargin: '-24px'});
    function watchPins(container) {
      edges.disconnect();
      for (const pin of container.querySelectorAll(':scope > [data-opening-pin]')) edges.observe(pin);
    }
    watchPins(plane);
    let index;
    const vector = plane.querySelector('[data-phone-artwork]');
    let moved = false;
    let hydrated = false;
    let zoomFrame;
    function refreshZoom() {
      cancelAnimationFrame(zoomFrame);
      zoomFrame = requestAnimationFrame(drawPins);
    }
    const matches = ([, , , , categories, district, price], chip, value) => {
      const filter = key => chip === key ? value : pending.get(key);
      return (!filter('category') || categories.includes(filter('category'))) &&
        (!filter('bezirk') || district === filter('bezirk')) && (!filter('price') || price === filter('price'));
    };
    const spots = () => index ??= JSON.parse(extra?.dataset.pinIndex || '[]');
    const rows = () => document.querySelectorAll('[data-list-slug]');
    const allowed = except => new Map(spots().filter(spot => matches(spot, except, '')).map(spot => [spot[0], spot[7]]));
    let search;
    let incomingRows;
    function applyFilters() {
      const slugs = allowed();
      const updateRows = () => {
        for (const row of rows()) row.hidden = !!row.dataset.originalId || !slugs.has(row.dataset.listSlug);
      };
      updateRows();
      const active = [...pending.values()].filter(Boolean).length;
      reset.hidden = active < 2;
      search?.refresh(active, pending.get('category'), pending.get('price'));
      // The parser may still be adding rows below the active filters.
      incomingRows?.disconnect();
      const list = document.querySelector('[data-sheet-content]');
      if (list && document.readyState === 'loading') {
        incomingRows = new MutationObserver(updateRows);
        incomingRows.observe(list, { childList: true });
      }
      drawPins();
    }
    function drawPins() {
      if (hydrated || !extra?.dataset.pinIndex) return;
      const pins = [];
      const rect = plane.getBoundingClientRect();
      // Keep native links, artwork and locale when the camera leaves the opening view.
      for (const spot of spots()) {
        const [slug, name, x, y, categories] = spot;
        const left = rect.left + rect.width * x / 100;
        const top = rect.top + rect.height * y / 100;
        if (left < -240 || left > innerWidth + 240 || top < -240 || top > innerHeight + 240 || !matches(spot) || (search && !search.accepts(slug))) continue;
        pins.push({slug, name, x, y, categories});
      }
      plane.dataset.filtered = '';
      extra.replaceChildren(...pins.map(({slug, name, x, y, categories}) => {
        const link = template.cloneNode(true);
        link.removeAttribute('data-clipped');
        const url = new URL(link.href);
        url.searchParams.set('r', slug);
        link.href = url.href;
        link.style.left = x + '%';
        link.style.top = y + '%';
        link.style.setProperty('--pin-order', String(Math.round(y * 1000)));
        link.classList.toggle(plane.dataset.mustClass, categories.includes('must-eats'));
        link.setAttribute('aria-label', name);
        link.querySelector('img').removeAttribute('fetchpriority');
        return link;
      }));
      watchPins(extra);
    }
    let dragged = false;
    let ready;
    const measure = () => {
      const [a, b = a] = fingers.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    // Only the first two-finger zoom uses this surface. Keep native links
    // for taps, keyboard navigation and any gesture before the sprite loads.
    const canvas = surface.querySelector('[data-zoom-pins]');
    const atlas = new Image();
    if (canvas && vector && matchMedia(PHONE_MEDIA).matches) atlas.src = '/pics/map/zoom-pins.webp?v=20261226b';
    let draw;
    function preparePins() {
      if (!canvas || !atlas.naturalWidth || !vector?.offsetWidth) return;
      const rect = surface.getBoundingClientRect();
      const pins = Array.from(plane.querySelectorAll(plane.hasAttribute('data-filtered')
        ? '[data-first-pins] a' : ':scope > a'), pin => ({
        x: parseFloat(pin.style.left) / 100,
        y: parseFloat(pin.style.top) / 100,
        column: pin.classList.contains(plane.dataset.mustClass) ? 120 : 0,
      })).sort((a, b) => a.y - b.y);
      if (!pins.length) return;
      const density = Math.min(3, devicePixelRatio);
      canvas.width = Math.round(rect.width * density);
      canvas.height = Math.round(rect.height * density);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(density, density);
      const row = document.documentElement.dataset.theme === 'dark' ? 120 : 0;
      draw = (x, y, size) => {
        ctx.clearRect(0, 0, rect.width, rect.height);
        for (const pin of pins) {
          const left = x + pin.x * size - 16.5;
          const top = y + pin.y * size - 28;
          if (left < -33 || top < -33 || left > rect.width || top > rect.height) continue;
          ctx.drawImage(atlas, pin.column, row, 120, 120, left, top, 33, 33);
        }
        if (canvas.hidden) {
          canvas.hidden = false;
          plane.dataset.drawingPins = '';
        }
      };
    }
    function restoreLinks() {
      if (!draw) return;
      draw = undefined;
      delete plane.dataset.drawingPins;
      canvas.hidden = true;
      canvas.width = canvas.height = 0;
    }
    let camera;
    let frame;
    let coverage;
    function move(from, to, factor) {
      if (!camera) {
        frame = surface.getBoundingClientRect();
        camera = plane.getBoundingClientRect();
        const bounds = vector?.getBoundingClientRect();
        // Keep the entire exposed area covered, including browser chrome.
        const edge = document.querySelector('[data-map-sheet]')?.getBoundingClientRect().top;
        coverage = bounds?.width ? {
          left: (bounds.left - camera.left) / camera.width,
          top: (bounds.top - camera.top) / camera.width,
          right: (bounds.right - camera.left) / camera.width,
          bottom: (bounds.bottom - camera.top) / camera.width,
          visible: edge > 0 ? edge - frame.top : frame.height,
        } : null;
      }
      const rect = camera;
      const size = Math.max(frame.width, frame.height, Math.min(16384, rect.width * factor));
      const ratio = size / rect.width;
      const limit = (pos, edge) => Math.min(0, Math.max(edge - size, pos));
      const x = limit(to.x - frame.left - (from.x - rect.left) * ratio, frame.width);
      const y = limit(to.y - frame.top - (from.y - rect.top) * ratio, frame.height);
      camera = { left: frame.left + x, top: frame.top + y, width: size, height: size };
      Object.assign(plane.style, {
        left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px',
      });
      // A pinch into the vector centre needs no surrounding raster grid.
      // Let the existing geographic links follow the plane without cloning.
      if (!plane.hasAttribute('data-moved') && (!coverage ||
          x + size * coverage.left > 0 || y + size * coverage.top > 0 ||
          x + size * coverage.right < frame.width || y + size * coverage.bottom < coverage.visible)) {
        plane.dataset.moved = '';
      }
      draw?.(x, y, size);
      moved = true;
    }
    const point = e => ({ x: e.clientX, y: e.clientY });
    surface.addEventListener('pointerdown', e => {
      if (e.button !== 0 || fingers.size >= 2) return;
      if (!fingers.size) { dragged = false; camera = undefined; }
      fingers.set(e.pointerId, point(e));
      if (fingers.size === 2) {
        dragged = true;
        preparePins();
      }
    }, options);
    window.addEventListener('pointermove', e => {
      const last = fingers.get(e.pointerId);
      if (!last) return;
      if (!dragged && Math.hypot(last.x - e.clientX, last.y - e.clientY) < 5) return;
      dragged = true;
      const from = measure();
      fingers.set(e.pointerId, point(e));
      const to = measure();
      move(from, to, from.span && to.span ? to.span / from.span : 1);
    }, options);
    const end = e => {
      if (!fingers.delete(e.pointerId)) return;
      if (!fingers.size) restoreLinks();
      if (!fingers.size && dragged && plane.hasAttribute('data-moved')) drawPins();
      if (!fingers.size) {
        ready?.();
        ready = undefined;
      }
    };
    window.addEventListener('pointerup', end, options);
    window.addEventListener('pointercancel', end, options);
    window.addEventListener('blur', () => { fingers.clear(); restoreLinks(); ready?.(); }, options);
    surface.addEventListener('dragstart', e => e.preventDefault(), options);
    surface.addEventListener('click', e => {
      if (!dragged || !e.detail) return;
      e.preventDefault();
      e.stopPropagation();
    }, { ...options, capture: true });
    surface.addEventListener('wheel', e => {
      e.preventDefault();
      camera = undefined;
      refreshZoom();
      move(point(e), point(e), 2 ** Math.max(-1, Math.min(1, -e.deltaY / 300)));
    }, { ...options, passive: false });
    surface.addEventListener('dblclick', e => {
      if (e.target.closest('a')) return;
      camera = undefined;
      refreshZoom();
      move(point(e), point(e), e.shiftKey ? .5 : 2);
    }, options);
    plane.hasGesture = () => moved || fingers.size > 0;
    plane.whenReleased = fn => {
      if (fingers.size) ready = fn;
      else fn();
    };
    plane.takeCamera = () => {
      restoreLinks();
      cancelAnimationFrame(zoomFrame);
      edges.disconnect();
      incomingRows?.disconnect();
      search?.close();
      controller.abort();
      delete plane.hasGesture;
      delete plane.whenReleased;
      delete plane.takeCamera;
      return moved ? plane.getBoundingClientRect() : null;
    };
    const bar = document.querySelector('[data-filter-chip-row]');
    if (!bar || bar.hasController || !window.HTMLDialogElement ||
        filteredUrl) {
      hydrated = true;
      return;
    }
    const reset = bar.parentElement.querySelector('[data-reset-filters]');
    function resetFilters() {
      pending.clear();
      for (const button of bar.querySelectorAll('button[name="chip"]')) highlight(button, false);
      applyFilters();
      bar.querySelector('button[value="category"]').focus({ preventScroll: true });
    }
    const recovery = () => bestRecovery(
      chip => spots().filter(spot => search.accepts(spot[0]) && matches(spot, chip, '')).length,
      chip => {
        pending.delete(chip);
        const button = bar.querySelector('button[value="' + chip + '"]');
        highlight(button, false);
        applyFilters();
        button.focus({ preventScroll: true });
      }
    );
    search = connectOpeningSearch(allowed, applyFilters, resetFilters, recovery);
    const inlineHost = bar.parentElement.querySelector('[data-first-inline]');
    const inlineMedia = matchMedia('(min-width:1024px), (orientation:landscape) and (max-height:500px) and (min-width:600px)');
    let dialog;
    let anchor;
    const selected = bar.dataset.selectedClass;
    function highlight(button, active) {
      button.parentElement.classList.toggle(selected, active);
    }
    const close = () => {
      if (anchor) {
        highlight(anchor, !!pending.get(anchor.value));
        anchor.setAttribute('aria-expanded', 'false');
        anchor = null;
      }
      dialog?.close?.();
      dialog?.remove();
      dialog = null;
    };
    const choose = event => {
      if (reset.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        close();
        resetFilters();
        return;
      }
      const button = event.target.closest('button[name="chip"]');
      if (!button || !bar.contains(button)) {
        if (dialog && !dialog.contains(event.target)) close();
        return;
      }
      const toggle = anchor === button;
      close();
      event.preventDefault();
      event.stopPropagation();
      if (toggle) return;
      const inline = inlineMedia.matches && inlineHost;
      const source = bar.parentElement.querySelector('[data-first-filter="' + button.value + '"]');
      if (!source) return;
      anchor = button;
      anchor.setAttribute('aria-expanded', 'true');
      highlight(button, true);
      dialog = document.createElement(inline ? 'div' : 'dialog');
      dialog.className = source.className;
      const sheet = source.firstElementChild.cloneNode(true);
      sheet.dataset.filterGrid = button.value;
      if (inline) {
        sheet.classList.add(inlineHost.dataset.inlineClass);
        sheet.setAttribute('role', 'group');
      }
      for (const icon of sheet.querySelectorAll('use[data-icon]')) icon.setAttribute('href', icon.dataset.icon);
      const activeClass = source.dataset.activeClass;
      for (const item of sheet.querySelectorAll('[data-option]')) {
        const active = item.dataset.option === (pending.get(button.value) || '');
        const value = item.dataset.option;
        const count = spots().filter(spot => (!search || search.accepts(spot[0])) && matches(spot, button.value, value)).length;
        item.disabled = !!value && !active && !count;
        item.classList.toggle(source.dataset.deadClass, item.disabled);
        const badge = item.querySelector('[data-option-count]');
        badge.textContent = String(count);
        if (value) item.setAttribute('aria-label', filterOptionName(badge.previousElementSibling.textContent, count));
        item.classList.toggle(activeClass, active);
        if (active) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
      }
      dialog.setAttribute('aria-label', sheet.getAttribute('aria-label'));
      dialog.append(sheet);
      dialog.onclick = e => {
        const option = e.target.closest('button');
        if (option?.hasAttribute('data-option')) {
          pending.set(button.value, option.dataset.option);
          applyFilters();
        }
        if (option || e.target === dialog) close();
      };
      dialog.oncancel = close;
      if (inline) inlineHost.append(dialog);
      else {
        document.body.append(dialog);
        dialog.showModal();
      }
      sheet.querySelector('[aria-current]')?.focus({ preventScroll: true });
    };
    const escape = e => { if (e.key === 'Escape' && inlineHost?.contains(dialog)) close(); };
    document.addEventListener('keydown', escape, options);
    document.addEventListener('click', choose, {capture: true, signal: controller.signal});
    controller.signal.addEventListener('abort', close, {once:true});
    bar.claimPicker = () => {
      reset.hidden = true;
      search?.close();
      search = undefined;
      // Keep the moved camera's pins until Leaflet or a new result set replaces them.
      const results = new MutationObserver(() => {
        hydrated = true;
        extra?.replaceChildren();
        plane.removeAttribute('data-filtered');
        watchPins(plane);
      });
      results.observe(plane, { childList: true });
      controller.signal.addEventListener('abort', () => results.disconnect(), { once: true });
      incomingRows?.disconnect();
      for (const row of rows()) row.hidden = false;
      document.removeEventListener('keydown', escape);
      for (const button of bar.querySelectorAll('button[name="chip"]')) highlight(button, false);
      document.removeEventListener('click', choose, true);
      const open = dialog && anchor.value;
      const scroll = dialog?.querySelector('[aria-current]')?.parentElement.scrollTop;
      if (anchor) anchor.setAttribute('aria-expanded', 'false');
      anchor = null;
      close();
      delete bar.claimPicker;
      return { open, pending, scroll };
    };
  }
  // The parser can keep receiving Next's data long after the controls are visible.
  // The sheet content follows the complete filter markup in the server document.
  const available = () => document.querySelector('[data-opening-plane] [data-opening-pin]') &&
    document.querySelector('[data-first-results]');
  if (document.readyState !== 'loading' || available()) {
    connect();
    return;
  }
  const observer = new MutationObserver(() => {
    if (available()) start();
  });
  function start() {
    observer.disconnect();
    document.removeEventListener('readystatechange', start);
    connect();
  }
  observer.observe(document, { childList: true, subtree: true });
  document.addEventListener('readystatechange', start, { once: true });
})();

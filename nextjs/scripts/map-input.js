import { connectOpeningSearch } from '../lib/map/openingSearch';

const filteredUrl = /[?&](cat|bezirk|price|open|q|saved|r|me)=/.test(location.search);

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
    let opened;
    let index;
    let moved = false;
    let hydrated = false;
    let zoomFrame;
    function refreshZoom() {
      cancelAnimationFrame(zoomFrame);
      zoomFrame = requestAnimationFrame(drawPins);
    }
    const matches = ([, , , , categories, district, price, open], chip, value) => {
      const filter = key => chip === key ? value : pending.get(key);
      return (!opened || open) && (!filter('category') || categories.includes(filter('category'))) &&
        (!filter('bezirk') || district === filter('bezirk')) && (!filter('price') || price === filter('price'));
    };
    const spots = () => index ??= JSON.parse(plane.dataset.pinIndex || '[]');
    const rows = () => document.querySelectorAll('[data-list-slug]');
    const allowed = () => new Set(spots().filter(spot => matches(spot)).map(spot => spot[0]));
    let search;
    let incomingRows;
    function applyFilters() {
      const slugs = allowed();
      const updateRows = () => {
        for (const row of rows()) row.hidden = !!row.dataset.originalId || !slugs.has(row.dataset.listSlug);
      };
      updateRows();
      search?.refresh(Boolean(opened || [...pending.values()].some(Boolean)));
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
      if (hydrated || !extra || !plane.dataset.pinIndex) return;
      const pins = [];
      const rect = plane.getBoundingClientRect();
      // Keep native links, artwork and locale when the camera leaves the first 16 pins.
      for (const spot of spots()) {
        const [slug, name, x, y, categories] = spot;
        const left = rect.left + rect.width * x / 100;
        const top = rect.top + rect.height * y / 100;
        if (left < -240 || left > innerWidth + 240 || top < -240 || top > innerHeight + 240 || !matches(spot) || (search && !search.accepts(slug))) continue;
        if (pins.some(pin => Math.hypot(pin.x - x, pin.y - y) * rect.width < 4600)) continue;
        pins.push({slug, name, x, y, categories});
      }
      plane.dataset.filtered = '';
      extra.replaceChildren(...pins.map(({slug, name, x, y, categories}) => {
        const link = template.cloneNode(true);
        const url = new URL(link.href);
        url.searchParams.set('r', slug);
        link.href = url.href;
        link.style.left = x + '%';
        link.style.top = y + '%';
        link.classList.toggle(plane.dataset.mustClass, categories.includes('must-eats'));
        link.setAttribute('aria-label', name);
        link.querySelector('[data-spot-name]').textContent = name;
        link.querySelector('img').removeAttribute('fetchpriority');
        return link;
      }));
    }
    let dragged = false;
    let ready;
    const measure = () => {
      const [a, b = a] = fingers.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    function move(from, to, factor) {
      const frame = surface.getBoundingClientRect();
      const rect = plane.getBoundingClientRect();
      const size = Math.max(frame.width, frame.height, Math.min(16384, rect.width * factor));
      const ratio = size / rect.width;
      const limit = (pos, edge) => Math.min(0, Math.max(edge - size, pos));
      const x = limit(to.x - frame.left - (from.x - rect.left) * ratio, frame.width);
      const y = limit(to.y - frame.top - (from.y - rect.top) * ratio, frame.height);
      Object.assign(plane.style, {
        left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px',
      });
      if (!moved) {
        plane.dataset.moved = '';
        if (fingers.size) drawPins();
        moved = true;
      }
    }
    const point = e => ({ x: e.clientX, y: e.clientY });
    surface.addEventListener('pointerdown', e => {
      if (e.button !== 0 || fingers.size >= 2) return;
      if (!fingers.size) dragged = false;
      fingers.set(e.pointerId, point(e));
      if (fingers.size === 2) dragged = true;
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
      if (!fingers.size && dragged) drawPins();
      if (!fingers.size) {
        ready?.();
        ready = undefined;
      }
    };
    window.addEventListener('pointerup', end, options);
    window.addEventListener('pointercancel', end, options);
    window.addEventListener('blur', () => { fingers.clear(); ready?.(); }, options);
    surface.addEventListener('dragstart', e => e.preventDefault(), options);
    surface.addEventListener('click', e => {
      if (!dragged || !e.detail) return;
      e.preventDefault();
      e.stopPropagation();
    }, { ...options, capture: true });
    surface.addEventListener('wheel', e => {
      e.preventDefault();
      refreshZoom();
      move(point(e), point(e), 2 ** Math.max(-1, Math.min(1, -e.deltaY / 300)));
    }, { ...options, passive: false });
    surface.addEventListener('dblclick', e => {
      if (e.target.closest('a')) return;
      refreshZoom();
      move(point(e), point(e), e.shiftKey ? .5 : 2);
    }, options);
    plane.whenReleased = fn => {
      if (fingers.size) ready = fn;
      else fn();
    };
    plane.takeCamera = () => {
      cancelAnimationFrame(zoomFrame);
      incomingRows?.disconnect();
      search?.close();
      controller.abort();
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
    search = connectOpeningSearch(allowed, applyFilters, () => {
      pending.clear();
      opened = false;
      for (const button of bar.querySelectorAll('button[name="chip"]')) highlight(button, false);
      applyFilters();
    });
    const inlineHost = bar.parentElement.querySelector('[data-first-inline]');
    const inlineMedia = matchMedia('(min-width:1024px), (orientation:landscape) and (max-height:500px) and (min-width:600px)');
    let dialog;
    let anchor;
    const selected = bar.dataset.selectedClass;
    function highlight(button, active) {
      const chip = button.value === 'open' ? button : button.parentElement;
      chip.classList.toggle(selected, active);
      if (button.value === 'open') button.setAttribute('aria-pressed', String(active));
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
      if (button.value === 'open') {
        opened = !opened;
        highlight(button, opened);
        applyFilters();
        return;
      }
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
        if (button.value === 'bezirk') {
          item.lastElementChild.textContent = value ? count + (count === 1 ? ' Spot' : ' Spots') : String(count);
        }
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
      search?.close();
      search = undefined;
      // Keep the moved camera's pins until Leaflet or a new result set replaces them.
      const results = new MutationObserver(() => {
        hydrated = true;
        extra?.replaceChildren();
        plane.removeAttribute('data-filtered');
        results.disconnect();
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
      return { open, pending, scroll, opened };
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

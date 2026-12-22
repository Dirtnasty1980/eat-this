import { buildSearchIndex, matchesSearch, needsFuzzy, parseQuery, searchRank, suggestSpots, type SearchDish, type SearchSpot } from './spotSearch';
import { buildCompletions } from './searchCompletions';
import { LIST_PHOTO_SIZES, listPhotoSources, detailPhotoSources } from './spotPhoto';
import { INITIAL_LIST_ROWS, LIST_ROWS_PER_BATCH } from './listWindow';
import { isLandscapePanelViewport, isPhoneViewport } from './viewport';
import { moveSuggestion, spotMeta, suggestionRows, kinds } from './searchPresentation';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { normalizeName } from '@/lib/normalizeName';
import { formatMapPriceLabel } from '@/app/components/map/restaurantDetail.helpers';
import sanityImageLoader from '@/lib/sanityImageLoader';
import type { Peek } from './mustEatPeek';
import type { MapRestaurant } from '@/lib/types';

type Row = SearchSpot & Pick<MapRestaurant, 'slug' | 'photo' | 'priceRange'> & { peek: Peek };
type Catalogue = { rows: Row[]; dishes: SearchDish[]; style: Record<string, string> };

export type OpeningCatalogue = Omit<Catalogue, 'rows'> & {
  columns: { [K in keyof Row]-?: Row[K][] };
};

function readCatalogue(source: string): Catalogue {
  const { columns, dishes, style } = JSON.parse(source) as OpeningCatalogue;
  const rows = columns._id.map((_id, i) => ({
    _id, slug: columns.slug[i], name: columns.name[i], district: columns.district[i],
    bezirk: columns.bezirk[i], categories: columns.categories[i], address: columns.address[i],
    cuisineType: columns.cuisineType[i], searchText: columns.searchText[i], photo: columns.photo[i],
    priceRange: columns.priceRange[i], peek: columns.peek[i],
  }));
  return { rows, dishes, style };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

const locale = () => document.documentElement.lang.startsWith('en') ? 'en' : 'de';
const district = (row: Row) => row.bezirk?.name ?? row.district;
const cuisine = (row: Row) => row.cuisineType && localizedCuisine(row.cuisineType, locale());

type Actions = WeakMap<HTMLButtonElement, () => void>;

function result(row: Row, css: Catalogue['style'], actions: Actions, openSpot: (row: Row) => void) {
  const slot = element('div', css.slot);
  slot.dataset.listRow = row._id;
  const card = element('button', css.card);
  card.type = 'button';
  card.setAttribute('role', 'button');
  actions.set(card, () => openSpot(row));
  const image = element('div', css.image);
  if (row.photo) {
    const rail = element('div', css.photos);
    rail.setAttribute('aria-hidden', 'true');
    const photo = element('span', css.photo);
    const picture = element('picture');
    const sources = listPhotoSources(row.photo);
    const img = element('img');
    img.loading = 'lazy';
    img.alt = '';
    img.sizes = LIST_PHOTO_SIZES;
    if (sources.srcSet) img.srcset = sources.srcSet;
    img.src = sources.src;
    img.draggable = false;
    picture.append(img);
    photo.append(picture);
    rail.append(photo);
    image.append(rail);
  } else card.dataset.paper = 'true';
  const body = element('div', css.body);
  const title = element('h2', css.name, normalizeName(row.name));
  title.style.setProperty('--name-length', String(title.textContent!.length));
  body.append(title);
  const meta = element('p', css.meta);
  for (const text of [district(row), cuisine(row), formatMapPriceLabel(row, locale())]) {
    if (text) meta.append(element('span', '', text));
  }
  if (meta.childElementCount) body.append(meta);
  card.append(image, body);
  if (row.peek.kind !== 'none') {
    const peek = element('span', css.peek);
    const img = element('img');
    img.loading = 'lazy';
    img.fetchPriority = 'low';
    img.alt = row.peek.kind === 'open' ? css.revealed : css.covered;
    img.src = row.peek.kind === 'open' ? sanityImageLoader({ src: row.peek.image, width: 180 }) : '/pics/card-back-sm.webp?v=20261028';
    peek.append(img, element('em', 'et-label-must-eat', 'Must Eat.'));
    card.append(peek);
  }
  slot.append(card);
  return slot;
}

// Keep the full application out of the first keystroke. Both renderers use
// the same matching, typo tolerance, completion, ranking and photo functions.
export function connectOpeningSearch(eligible: () => Set<string>, changed: () => void, resetFilters: () => void) {
  const input = document.querySelector<HTMLInputElement & { settleSearch?: () => Promise<void> }>('input[name="map-search"]');
  const form = input?.form;
  const box = document.querySelector<HTMLElement>('[data-first-suggestions]');
  const results = document.querySelector<HTMLElement>('[data-first-results]');
  const templates = document.querySelector<HTMLTemplateElement>('[data-opening-templates]')?.content;
  const detail = document.querySelector<HTMLElement>('[data-first-detail]');
  const catalogue = templates?.querySelector('[data-opening-catalogue]');
  if (!input || !form || !box || !results || !catalogue || !templates || !detail) return;
  const readRows = () => readCatalogue(catalogue.textContent!);
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const capture = { ...options, capture: true };
  const actions: Actions = new WeakMap();
  // React can intercept discrete events at the root before it has mounted
  // the map. Accept only the opening controls and retire them as one group.
  window.addEventListener('click', event => {
    const button = event.target instanceof Element && event.target.closest('button');
    if (!button) return;
    const run = actions.get(button);
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  }, capture);
  const css = JSON.parse(box.dataset.style!);
  const clear = form.querySelector<HTMLButtonElement>('[data-first-clear]');
  const original = Array.from(results.parentElement!.querySelectorAll<HTMLElement>('[data-list-row]'));
  let data: Catalogue;
  let engine: ReturnType<typeof createEngine> | undefined;
  let submitted = '';
  let hits: Row[] = [];
  let matches: Set<string> | undefined;
  let more: IntersectionObserver | undefined;
  let dismissed = false;
  let lastSuggestions = '';
  let lastRows = '';
  let chipsActive = false;
  let previousScroll = 0;

  // Fetch the app normally. Only postpone replacing active controls, bounded
  // even when a visitor keeps typing. A selected preview can hand off at once.
  let lastInput = -Infinity;
  const pointers = new Set<number>();
  const touch = () => { lastInput = performance.now(); };
  let lastRelease = -Infinity;
  const release = (event: PointerEvent) => {
    if (pointers.delete(event.pointerId)) lastInput = lastRelease = performance.now();
  };
  window.addEventListener('pointerup', release, capture);
  window.addEventListener('pointercancel', release, capture);
  window.addEventListener('pointerdown', event => {
    const target = event.target;
    if (target instanceof Node && (form.contains(target) || box.contains(target) || results.parentElement?.contains(target))) {
      pointers.add(event.pointerId);
      touch();
    }
  }, capture);
  input.settleSearch = async () => {
    const start = performance.now();
    while (!controller.signal.aborted && !detail.childElementCount) {
      const now = performance.now();
      // Keep held results mounted through pointerup and the following click.
      // A lost pointer event must not keep the app waiting indefinitely.
      const until = pointers.size ? now + 50 : Math.max(lastRelease + 100, Math.min(lastInput + 250, start + 700));
      const wait = Math.min(until, start + 2000) - now;
      if (wait <= 0) break;
      await new Promise(resolve => setTimeout(resolve, wait));
    }
  };

  function closeSpot() {
    if (!detail!.childElementCount) return;
    detail!.replaceChildren();
    delete input!.dataset.openingSpot;
    delete input!.dataset.openingOrigin;
    window.scrollTo({ top: previousScroll, behavior: 'instant' });
  }

  function openSpot(row: Row, origin: 'list' | 'search' = 'list') {
    // The full detail uses the normal in-app selection and Back history.
    if (!detail!.childElementCount) previousScroll = scrollY;
    input!.dataset.openingSpot = row._id;
    input!.dataset.openingOrigin = origin;
    if (origin === 'search') {
      input!.dataset.openingScroll = String(box!.querySelector('ul')?.scrollTop ?? 0);
      dismissed = true;
      showSuggestions();
    }
    input!.blur();
    const hero = templates!.querySelector('header')!.cloneNode(true) as HTMLElement;
    const back = hero.querySelector('button')!;
    if (origin === 'search') back.setAttribute('aria-label', locale() === 'en' ? 'Search' : 'Suche');
    actions.set(back, () => {
      closeSpot();
      if (origin === 'search') {
        input!.focus({ preventScroll: true });
        const list = box!.querySelector('ul');
        if (list) list.scrollTop = Number(input!.dataset.openingScroll ?? 0);
      }
      delete input!.dataset.openingScroll;
    });
    if (row.photo) {
      const cover = back.parentElement!;
      delete cover.dataset.paper;
      const photo = element('img', data.style.preview);
      const sources = detailPhotoSources(row.photo);
      photo.alt = '';
      photo.sizes = sources.sizes;
      if (sources.srcSet) photo.srcset = sources.srcSet;
      photo.src = sources.src;
      cover.prepend(photo);
    }
    const title = hero.querySelector('h2')!;
    const name = normalizeName(row.name);
    title.textContent = name;
    title.style.setProperty('--name-length', String(Math.max(1, name.length)));
    title.style.setProperty('--word-length', String(Math.max(1, ...name.split(/\s+/).map(w => w.length))));
    hero.querySelector('p')?.remove();
    const meta = element('p', data.style.heroMeta);
    const secondary = [cuisine(row), formatMapPriceLabel(row, locale())].filter(Boolean).join(' · ');
    for (const value of [district(row), secondary]) if (value) meta.append(element('span', '', value));
    if (meta.childElementCount) title.after(meta);
    const preview = element('div');
    preview.dataset.detailRoot = 'preview';
    preview.setAttribute('aria-busy', 'true');
    preview.append(hero);
    detail!.replaceChildren(preview);
    if (isPhoneViewport() && !isLandscapePanelViewport()) {
      window.scrollBy({ top: detail!.getBoundingClientRect().top - 68, behavior: 'instant' });
    }
  }

  function createEngine() {
    data ??= readRows();
    const rows = data.rows;
    const index = buildSearchIndex(rows, data.dishes);
    const complete = buildCompletions(rows, data.dishes);
    return { rows, index, complete };
  }

  function showSuggestions() {
    const query = input!.value.trim();
    input!.toggleAttribute('data-dismissed', dismissed);
    if (clear) clear.hidden = !input!.value;
    if (!query || query === submitted || dismissed) {
      lastSuggestions = '';
      box!.replaceChildren();
      return;
    }
    const { rows, index, complete } = engine ??= createEngine();
    const allowed = eligible();
    const keep = (row: Row) => allowed.has(row.slug);
    const terms = query.length < 2 ? [] : complete(query, new Set(rows.filter(keep).map(r => r._id)));
    const spots = suggestSpots(rows, index, query, { keep });
    // Keep an unchanged target in place between touch and click.
    const entries = suggestionRows(query, spots, terms);
    const signature = JSON.stringify(entries.map(item => 'label' in item ? [item.kind, item.label] : item.spot._id));
    if (signature === lastSuggestions && box!.childElementCount) return;
    lastSuggestions = signature;
    const panel = element('div', css.box);
    panel.dataset.mapSearchSuggestions = '';
    panel.style.setProperty('--map-search-room', (window.visualViewport?.height ?? innerHeight) + 'px');
    const list = element('ul', css.list);
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', locale() === 'en' ? 'Suggestions' : 'Vorschläge');
    for (const item of entries) {
      const li = element('li');
      const button = element('button', css.button);
      button.type = 'button';
      button.onmousedown = e => e.preventDefault();
      const label = 'label' in item ? item.label : item.name;
      const meta = 'label' in item ? kinds[locale()][item.kind] : spotMeta(item.spot, locale());
      button.append(element('span', css.name, label));
      if (meta) button.append(element('span', css.meta, meta));
      actions.set(button, () => 'label' in item ? submit(item.label) : openSpot(item.spot, 'search'));
      li.append(button);
      list.append(li);
    }
    if (list.childElementCount) panel.append(list);
    else {
      const none = element('p', css.empty, locale() === 'en' ? 'No spot found' : 'Kein Spot gefunden');
      none.setAttribute('role', 'status');
      panel.append(none);
    }
    box!.replaceChildren(...(panel.childElementCount ? [panel] : []));
  }

  function restore() {
    lastRows = '';
    more?.disconnect();
    results!.replaceChildren();
    for (const row of original) {
      if (row.dataset.originalId) {
        row.dataset.listRow = row.dataset.originalId;
        delete row.dataset.originalId;
        row.hidden = false;
      }
    }
  }

  function renderList() {
    const allowed = eligible();
    data ??= readRows();
    const filtered = (submitted ? hits : data.rows).filter(r => allowed.has(r.slug));
    const signature = JSON.stringify(filtered.map(row => row._id));
    if (filtered.length && signature === lastRows) return;
    lastRows = signature;
    more?.disconnect();
    for (const row of original) {
      row.dataset.originalId ??= row.dataset.listRow;
      delete row.dataset.listRow;
      row.hidden = true;
    }
    let count = 0;
    const append = (amount: number) => {
      results!.append(...filtered.slice(count, count + amount).map(row => result(row, data.style, actions, openSpot)));
      count += amount;
      more?.disconnect();
      if (count < filtered.length && more) more.observe(results!.lastElementChild!);
    };
    results!.replaceChildren();
    if (typeof IntersectionObserver !== 'undefined') {
      more = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) append(LIST_ROWS_PER_BATCH);
      }, { rootMargin: '320px' });
    }
    append(INITIAL_LIST_ROWS);
    if (!filtered.length) {
      const variant = !submitted ? 2 : chipsActive ? 1 : 0;
      const empty = templates!.querySelectorAll('[role="status"]')[variant].cloneNode(true) as HTMLElement;
      const message = empty.querySelector('p')!;
      message.textContent = message.textContent.replace('__query__', () => submitted);
      actions.set(empty.querySelector('button')!, chipsActive ? resetFilters : () => submit(''));
      results!.append(empty);
    }
  }

  function filter() {
    if (submitted) {
      const { rows, index } = engine ??= createEngine();
      const tokens = parseQuery(submitted, index);
      const fuzzy = needsFuzzy(index, tokens);
      hits = rows.filter(r => matchesSearch(index.get(r._id)!, tokens, fuzzy))
        .sort((a, b) => searchRank(index.get(a._id)!, tokens) - searchRank(index.get(b._id)!, tokens));
      matches = new Set(hits.map(r => r.slug));
    } else {
      matches = undefined;
      restore();
    }
    changed();
  }

  function submit(value: string) {
    closeSpot();
    touch();
    submitted = value.trim();
    input!.value = submitted;
    dismissed = true;
    showSuggestions();
    input!.blur();
    const url = new URL(location.href);
    if (submitted) url.searchParams.set('q', submitted);
    else url.searchParams.delete('q');
    history.replaceState(history.state, '', url.href);
    filter();
  }

  window.addEventListener('submit', event => {
    if (event.target === form) {
      event.preventDefault();
      event.stopPropagation();
      submit(input.value);
      return;
    }
    const card = event.target;
    if (!(card instanceof HTMLFormElement) || !original.includes(card)) return;
    data ??= readRows();
    const row = data.rows.find(r => r._id === card.dataset.listRow);
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    openSpot(row);
  }, capture);
  const update = (event: Event) => {
    if (event.target !== input) return;
    touch();
    closeSpot();
    dismissed = false;
    showSuggestions();
  };
  window.addEventListener('input', update, capture);
  window.addEventListener('focus', update, capture);
  if (clear) actions.set(clear, () => submit(''));
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !form.contains(event.target) && !box.contains(event.target)) {
      dismissed = true;
      showSuggestions();
    }
  }, options);
  document.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && detail.childElementCount) {
      event.preventDefault();
      closeSpot();
      return;
    }
    if (!box.childElementCount) return;
    moveSuggestion(event, box, input);
    if (event.key === 'Escape') {
      event.preventDefault();
      input.focus({ preventScroll: true });
      dismissed = true;
      showSuggestions();
    }
  }, options);
  if (input.value) { touch(); showSuggestions(); }

  return {
    accepts: (slug: string) => !matches || matches.has(slug),
    refresh(active: boolean) {
      chipsActive = active;
      if (submitted || chipsActive) renderList();
      else restore();
    },
    close() {
      controller.abort();
      delete input.settleSearch;
      detail.replaceChildren();
      box.replaceChildren();
      if (clear) clear.hidden = true;
      restore();
    },
  };
}

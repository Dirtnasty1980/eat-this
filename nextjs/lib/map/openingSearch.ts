import { watchDraftPanel, watchSearchFocus } from './searchDraft';
import { preferFullPriceRange } from './priceBuckets';
import { listTip } from './categoryTip';
import { buildSearchIndex, matchesSearch, needsFuzzy, parseQuery, searchRank, searchAlternatives, orderSearchHits, type SearchDish, type SearchSpot } from './spotSearch';
import { type FilterRecovery, recoveryLabels } from './filterRecovery';
import { buildCompletions } from './searchCompletions';
import { detailPhotoSources } from './spotPhoto';
import { INITIAL_LIST_ROWS, LIST_ROWS_PER_BATCH } from './listWindow';
import { isLandscapePanelViewport, isPhoneViewport } from './viewport';
import { revealPhoneSearch } from './phoneSearchPanel';
import { alternativeLabel, completionMeta, detailCloseLabel, searchCountLabel, moveSuggestion, spotMeta, suggestionRows } from './searchPresentation';
import { normalizeName } from '@/lib/normalizeName';
import { spotFacts, nameMeasure } from './spotTypography';
import { mapCardThumbnail, type Peek } from './mustEatPeek';
import type { MapRestaurant } from '@/lib/types';

type Row = SearchSpot & Pick<MapRestaurant, 'slug' | 'photo' | 'priceRange' | 'categoryTips'> & { peek: Peek };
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
    priceRange: columns.priceRange[i], peek: columns.peek[i], categoryTips: columns.categoryTips[i],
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
type Actions = WeakMap<HTMLButtonElement, () => void>;

function factsFor(row: Row, className: string) {
  const meta = element('p', className);
  meta.dataset.spotFacts = '';
  for (const { key, label, value, long } of spotFacts(row, locale())) {
    const field = element('span');
    field.dataset.fact = key;
    const heading = element('small', '', '[' + label + ']');
    heading.setAttribute('aria-hidden', 'true');
    const text = element('span', '', value);
    if (long) text.dataset.long = '';
    field.append(heading, text);
    meta.append(field);
  }
  return meta;
}

function result(row: Row, open: number | null | undefined, css: Catalogue['style'], actions: Actions, openSpot: (row: Row) => void, tip?: string) {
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
    const sources = detailPhotoSources(row.photo);
    const img = element('img');
    img.loading = 'lazy';
    img.alt = '';
    img.sizes = sources.sizes;
    if (sources.srcSet) img.srcset = sources.srcSet;
    img.src = sources.src;
    img.draggable = false;
    picture.append(img);
    photo.append(picture);
    rail.append(photo);
    image.append(rail);
  } else {
    const notice = element('span', css.photoNotice, css.photosSoon);
    notice.dataset.photoNotice = '';
    notice.setAttribute('aria-hidden', 'true');
    image.append(notice);
  }
  const body = element('div', css.body);
  const title = element('h2', css.name, normalizeName(row.name));
  title.style.setProperty('--name-measure', String(nameMeasure(title.textContent!)));
  body.append(title);
  const meta = factsFor(row, css.meta);
  if (meta.childElementCount) body.append(meta);
  if (tip) {
    const line = element('p', css.categoryTip, tip);
    line.dataset.categoryTip = '';
    body.append(line);
  }
  card.append(image, body);
  if (open != null) {
    const tone = open ? 'et-label-open' : 'et-label-closed';
    card.append(element('span', `et-label ${tone} ${css.openPill}`, open ? css.open : css.closed));
  }
  if (row.peek.kind !== 'none') {
    const peek = element('span', css.peek);
    const img = element('img');
    img.fetchPriority = 'low';
    img.alt = row.peek.kind === 'open' ? css.revealed : css.covered;
    img.src = mapCardThumbnail(row.peek.kind === 'open' ? row.peek.image : undefined);
    peek.append(img);
    card.append(peek);
  }
  slot.append(card);
  return slot;
}

// Keep the full application out of the first keystroke. Both renderers use
// the same matching, typo tolerance, completion, ranking and photo functions.
export function connectOpeningSearch(
  eligible: (except?: FilterRecovery['chip']) => Map<string, number | null>,
  changed: () => void,
  resetFilters: () => void,
  recovery: () => FilterRecovery | undefined
) {
  const input = document.querySelector<HTMLInputElement & { settleSearch?: () => Promise<void>; openingQuery?: string }>('input[name="map-search"]');
  const form = input?.form;
  const box = document.querySelector<HTMLElement>('[data-first-suggestions]');
  const results = document.querySelector<HTMLElement>('[data-first-results]');
  const sheet = results?.closest('[data-map-sheet]') ?? null;
  const countLabel = sheet?.querySelector('[data-search-count]');
  const templates = document.querySelector<HTMLTemplateElement>('[data-opening-templates]')?.content;
  const detail = document.querySelector<HTMLElement>('[data-first-detail]');
  const backTemplate = templates?.querySelector<HTMLButtonElement>('[data-map-back]');
  const catalogue = templates?.querySelector('[data-opening-catalogue]');
  if (!input || !form || !box || !results || !catalogue || !templates || !detail || !backTemplate) return;
  const readRows = () => readCatalogue(catalogue.textContent!);
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const capture = { ...options, capture: true };
  watchSearchFocus(form, controller.signal);
  let releasePanel: (() => void) | undefined;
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
  let matches: Map<string, number> | undefined;
  let more: IntersectionObserver | undefined;
  let dismissed = false;
  let lastSuggestions = '';
  let lastRows = '';
  let activeFilters = 0;
  let category: string | undefined;
  let price: string | undefined;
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
    const back = backTemplate!.cloneNode(true) as HTMLButtonElement;
    back.setAttribute('aria-label', detailCloseLabel(origin, locale()));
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
      const cover = hero.querySelector<HTMLElement>('[data-spot-cover]')!;
      cover.querySelector('[data-photo-notice]')?.remove();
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
    title.style.setProperty('--name-measure', String(nameMeasure(name)));
    hero.querySelector('[data-spot-facts]')?.remove();
    const meta = factsFor(row, data.style.meta);
    if (meta.childElementCount) title.after(meta);
    const preview = element('div');
    preview.dataset.detailRoot = 'preview';
    preview.setAttribute('aria-busy', 'true');
    preview.append(back, hero);
    detail!.replaceChildren(preview);
    if (isPhoneViewport() && !isLandscapePanelViewport()) {
      window.scrollBy({ top: detail!.getBoundingClientRect().top - 68, behavior: 'instant' });
    }
  }

  function createEngine() {
    data ??= readRows();
    const rows = data.rows;
    const index = buildSearchIndex(rows, data.dishes);
    const complete = buildCompletions(rows, data.dishes, index);
    return { rows, index, complete };
  }

  function ranksFor(query: string) {
    const { rows, index } = engine ??= createEngine();
    const tokens = parseQuery(query, index);
    const fuzzy = needsFuzzy(index, tokens);
    const ranks = new Map<string, number>();
    if (!tokens.length) return ranks;
    for (const row of rows) {
      const entry = index.get(row._id)!;
      if (matchesSearch(entry, tokens, fuzzy)) ranks.set(row.slug, searchRank(entry, tokens));
    }
    return ranks;
  }

  function orderRows(rows: Row[], query: string, ranks?: Map<string, number>) {
    preferFullPriceRange(rows, price);
    return ranks ? orderSearchHits(rows, query, row => ranks.get(row.slug)!) : rows;
  }

  function showSuggestions() {
    const query = input!.value.trim();
    input!.toggleAttribute('data-dismissed', dismissed);
    if (clear) clear.hidden = !input!.value;
    if (!query || query === submitted || dismissed) {
      lastSuggestions = '';
      releasePanel?.();
      releasePanel = undefined;
      box!.replaceChildren();
      return;
    }
    const { rows, index, complete } = engine ??= createEngine();
    const allowed = eligible();
    const keep = (row: Row) => allowed.has(row.slug);
    const terms = query.length < 2 ? [] : complete(query, new Set(rows.filter(keep).map(r => r._id)));
    const ranks = ranksFor(query);
    const spots = orderRows(rows.filter(r => keep(r) && ranks.has(r.slug)), query, ranks);
    // Keep an unchanged target in place between touch and click.
    const fallback = !spots.length && !terms.length ? searchAlternatives(rows, index, query, keep) : undefined;
    const entries = suggestionRows(query, fallback?.spots ?? spots, terms);
    const signature = JSON.stringify([query, fallback?.kind, entries.map(item => 'label' in item ? [item.kind, item.label, item.discoverCount] : item.spot._id)]);
    if (signature === lastSuggestions && box!.childElementCount) return;
    lastSuggestions = signature;
    const panel = element('div', css.box);
    panel.dataset.mapSearchSuggestions = '';
    if (fallback) {
      const heading = element('p', css.heading, alternativeLabel(fallback.kind, locale()));
      heading.setAttribute('role', 'status');
      panel.append(heading);
    }
    const list = element('ul', css.list);
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', locale() === 'en' ? 'Suggestions' : 'Vorschläge');
    for (const item of entries) {
      const li = element('li');
      const button = element('button', css.button);
      button.type = 'button';
      button.onmousedown = e => e.preventDefault();
      const label = 'label' in item ? item.label : item.name;
      const meta = 'label' in item ? completionMeta(item, locale()) : spotMeta(item.spot, locale(), query);
      if ('label' in item && item.discoverCount) button.dataset.discover = String(item.discoverCount);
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
    if (box!.firstElementChild) {
      box!.firstElementChild.replaceChildren(...panel.childNodes);
    } else {
      box!.append(panel);
      releasePanel = watchDraftPanel(panel, () => {
        dismissed = true;
        showSuggestions();
      });
    }
  }

  function restore() {
    if (countLabel) {
      countLabel.textContent = searchCountLabel(eligible().size, locale());
      countLabel.removeAttribute('data-narrowed');
    }
    lastRows = '';
    more?.disconnect();
    for (const row of original) {
      if (row.dataset.originalId) {
        row.dataset.listRow = row.dataset.originalId;
        delete row.dataset.originalId;
        row.hidden = false;
      }
    }
    results!.replaceChildren();
  }

  function renderList() {
    const allowed = eligible();
    data ??= readRows();
    const ranks = matches;
    const filtered = orderRows(data.rows.filter(r => allowed.has(r.slug) && (!ranks || ranks.has(r.slug))), submitted, ranks);
    if (countLabel) {
      countLabel.textContent = searchCountLabel(filtered.length, locale());
      countLabel.toggleAttribute('data-narrowed', !!(submitted || activeFilters));
    }
    const signature = JSON.stringify([category, submitted, filtered.map(row => row._id)]);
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
      results!.append(...filtered.slice(count, count + amount).map(row => result(
        row, allowed.get(row.slug), data.style, actions, openSpot, listTip(row, locale(), category, submitted)
      )));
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
      const clearSearch = matches?.size === 0;
      const variant = !submitted ? 2 : clearSearch ? 0 : 1;
      const empty = templates!.querySelectorAll('[role="status"]')[variant].cloneNode(true) as HTMLElement;
      const button = empty.querySelector('button')!;
      const message = empty.querySelector('p')!;
      const option = activeFilters && !clearSearch ? recovery() : undefined;
      if (option) {
        const { title, action } = recoveryLabels(option, locale());
        empty.dataset.recovery = '';
        empty.querySelector('span')?.remove();
        message.remove();
        empty.querySelector('h3')!.textContent = title;
        button.textContent = action;
        button.dataset.relaxFilter = option.chip;
        actions.set(button, option.remove);
      } else {
        message.textContent = message.textContent.replace('__query__', () => submitted);
        actions.set(button, clearSearch ? () => submit('') : resetFilters);
      }
      results!.append(empty);
      if (submitted && engine) {
        const relaxed = option && eligible(option.chip);
        const alternatives = searchAlternatives(engine.rows, engine.index, submitted,
          row => allowed.has(row.slug), relaxed && (row => relaxed.has(row.slug)));
        if (!alternatives) return;
        empty.dataset.alternatives = '';
        if (!option) {
          empty.querySelector('span')?.remove();
          message.remove();
          button.className = 'et-btn et-btn-sm et-btn-text';
          empty.querySelector('h3')!.textContent = alternativeLabel(alternatives.kind, locale());
        }
        for (const row of alternatives.spots) {
          const card = result(row, allowed.get(row.slug), data.style, actions, openSpot);
          card.dataset.recommendation = alternatives.kind;
          results!.append(card);
        }
      }
    }
  }

  function filter() {
    matches = submitted ? ranksFor(submitted) : undefined;
    if (!submitted) {
      restore();
    }
    changed();
  }

  function submit(value: string) {
    closeSpot();
    touch();
    submitted = value.trim();
    input!.openingQuery = submitted;
    input!.value = submitted;
    dismissed = true;
    showSuggestions();
    input!.blur();
    const url = new URL(location.href);
    if (submitted) url.searchParams.set('q', submitted);
    else url.searchParams.delete('q');
    history.replaceState(history.state, '', url.href);
    filter();
    if (submitted) revealPhoneSearch(sheet);
  }

  window.addEventListener('submit', event => {
    if (event.target === form) {
      event.preventDefault();
      event.stopPropagation();
      submit(input.value);
      return;
    }
    // The form replays heart taps after sign-in state is available.
    if (event.submitter?.hasAttribute('data-list-heart')) return;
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
    refresh(active: number, selectedCategory?: string, selectedPrice?: string) {
      category = selectedCategory;
      price = selectedPrice;
      activeFilters = active;
      if (submitted || activeFilters) renderList();
      else restore();
    },
    close() {
      // WebKit can clamp the document to the top when the temporary rows
      // disappear. Keep the reader's position until the filtered rows mount.
      if (submitted && !detail.childElementCount && isPhoneViewport() && window.scrollY > 0) {
        sheet?.setAttribute('data-opening-scroll', String(window.scrollY));
      }
      controller.abort();
      releasePanel?.();
      delete input.settleSearch;
      detail.replaceChildren();
      box.replaceChildren();
      if (clear) clear.hidden = true;
      restore();
    },
  };
}

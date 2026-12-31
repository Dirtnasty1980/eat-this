import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { isPhoneViewport } from './viewport';
import { transferPadding, type DetailMap } from './useDetailMap';
import type { ListCenter } from './listCenter';
import { buildMapFilterIndex, resolveMapFilterState, writeMapFilterParams, type MapFilterState } from './mapFilterParams';
import type { MapRestaurant } from '@/lib/types';

type Camera = NonNullable<DetailMap['overviewCamera']['current']>;
type Visit = {
  query: string;
  top: number;
  area: string[] | null;
  camera: Camera | null;
  visible?: string[];
  detailTop?: number;
  url?: string;
};

export function filterIdentity(f: MapFilterState) {
  return JSON.stringify([f.category, f.bezirk, f.price, f.openOnly, f.savedOnly, f.search]);
}

// ScrollRestorer stamps each history entry. Even identical links opened
// independently must not inherit a magazine return.
function articleKey(key: string) {
  const entry = history.state?.__scrollKey;
  return entry ? key + ':article:' + entry : null;
}

function readVisit(key: string): Visit | null {
  try {
    const visit: Visit = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (visit?.url && visit.url !== location.href) return null;
    if (!visit || typeof visit.query !== 'string' || !Number.isFinite(visit.top) || visit.top < 0) return null;
    const ids = (value: unknown) => Array.isArray(value) && value.every(id => typeof id === 'string');
    if (visit.area !== null && !ids(visit.area)) return null;
    if (visit.visible && !ids(visit.visible)) return null;
    const c = visit.camera;
    if (c && (!c.padding || ![c.latitude, c.longitude, c.zoom, c.viewportHeight,
      ...Object.values(c.padding)].every(Number.isFinite) || Math.abs(c.latitude) > 85.1 ||
      c.zoom < 0 || c.zoom > 24)) return null;
    return visit;
  } catch { return null; }
}

interface Options {
  active: boolean;
  list: boolean;
  restaurants: MapRestaurant[];
  filters: MapFilterState;
  port: RefObject<HTMLDivElement | null>;
  departureTop: RefObject<number>;
  manual: RefObject<Camera | null>;
  run?: DetailMap['run'];
  overview: DetailMap['overviewCamera'];
  interacted: RefObject<boolean>;
  follows: RefObject<boolean>;
  visible?: ReadonlySet<string>;
  area: ReadonlySet<string> | null;
  setArea: (ids: ReadonlySet<string> | null) => void;
  setCenter: (center: ListCenter) => void;
}

// A plain Map link resumes the last list in this tab. The URL controller
// handles restored filters exactly like inbound filters, including slug checks.
export function useMapResume(options: Options) {
  const { active, list, filters, restaurants, port, manual, overview, interacted, follows, setArea, setCenter } = options;
  const { run } = options;
  const identity = filterIdentity(filters);
  const [restored, setRestored] = useState<{ identity: string; top: number; camera: boolean } | null>(null);
  const latest = useRef(options);
  const scroll = useRef(0);
  const restoredOnce = useRef(false);
  const [pending, setPending] = useState<Visit | null>(null);
  const started = useRef(false);
  const ready = active && restaurants.length > 0;
  useLayoutEffect(() => {
    latest.current = options;
  });
  useLayoutEffect(() => {
    if (!ready || restoredOnce.current) return;
    const key = 'eat-this:map:1:' + location.pathname;
    const entry = articleKey(key);
    const first = !started.current;
    const article = first ? entry && readVisit(entry) : pending;
    // On history navigation Next can mount the cached list first. Wait for
    // useMapDeepLinks to open the URL's spot before consuming its list offset.
    if (first && list && article) {
      const slug = new URLSearchParams(location.search).get('r');
      if (slug && restaurants.some(r => r.slug === slug)) return;
    }
    started.current = true;
    if (!list) {
      if (article && !pending) {
        scroll.current = article.top;
        setPending(article);
      }
      return;
    }
    restoredOnce.current = true;
    const visit = article || (first && !location.search && !location.hash && readVisit(key));
    if (!visit) return;
    setPending(null);
    const index = buildMapFilterIndex([restaurants]);
    const incoming = resolveMapFilterState(visit.query, index);
    const params = new URLSearchParams();
    writeMapFilterParams(params, incoming, index);
    if (!article && params.size) history.replaceState(history.state, '', location.pathname + '?' + params);
    if (visit.camera) {
      interacted.current = follows.current = true;
      const camera = visit.camera;
      overview.current = manual.current = camera;
      if (pending) run?.(map => {
        map.resize();
        map.flyTo({
          center: [camera.longitude, camera.latitude], zoom: camera.zoom, duration: 0,
          padding: transferPadding(camera, map.getContainer().clientHeight),
        });
      }, true);
      setCenter({ lat: visit.camera.latitude, lng: visit.camera.longitude,
        visible: visit.visible ? new Set(visit.visible) : undefined });
    }
    if (visit.area) setArea(new Set(visit.area));
    setRestored({ identity: filterIdentity(incoming), top: visit.top, camera: !!visit.camera });
  }, [ready, list, restaurants, overview, manual, interacted, follows, setArea, setCenter, pending, run]);

  useLayoutEffect(() => {
    if (list || !pending?.detailTop || isPhoneViewport()) return;
    const top = pending.detailTop;
    let frames = 0;
    let frame = 0;
    const cancel = () => cancelAnimationFrame(frame);
    const restore = () => {
      const detail = document.querySelector<HTMLElement>('[data-detail-scroll]');
      if (detail) {
        detail.scrollTop = top;
        if (Math.abs(detail.scrollTop - top) < 2) return;
      }
      if (++frames < 90) frame = requestAnimationFrame(restore);
    };
    frame = requestAnimationFrame(restore);
    window.addEventListener('wheel', cancel, { passive: true });
    return () => { cancel(); window.removeEventListener('wheel', cancel); };
  }, [list, pending]);

  useLayoutEffect(() => {
    if (!restored) return;
    if (restored.identity !== identity) {
      setRestored(null);
      return;
    }
    const frame = requestAnimationFrame(() => {
      if (isPhoneViewport()) window.scrollTo({ top: restored.top, behavior: 'instant' });
      else if (port.current) port.current.scrollTop = restored.top;
    });
    return () => cancelAnimationFrame(frame);
  }, [restored, identity, port]);

  useLayoutEffect(() => {
    if (!ready || !list) return;
    const target = isPhoneViewport() ? window : port.current;
    const remember = () => { scroll.current = target instanceof HTMLElement ? target.scrollTop : window.scrollY; };
    remember();
    target?.addEventListener('scroll', remember, { passive: true });
    return () => target?.removeEventListener('scroll', remember);
  }, [ready, list, port]);

  useLayoutEffect(() => {
    if (!ready) return;
    const key = 'eat-this:map:1:' + location.pathname;
    const save = (event?: Event) => {
      if (!restoredOnce.current && !pending) return;
      const state = latest.current;
      const params = new URLSearchParams();
      writeMapFilterParams(params, state.filters, buildMapFilterIndex([state.restaurants]));
      // WebKit can defer the final scroll event past the tap or pagehide.
      // For a detail use the position captured synchronously at selection.
      const content = state.port.current;
      const listTop = state.list && content?.isConnected
        ? (isPhoneViewport() ? window.scrollY : content.scrollTop)
        : scroll.current;
      const top = pending?.top ?? (state.list ? listTop : state.departureTop.current);
      const visit: Visit = {
        query: params.toString(), top: Math.max(0, top),
        area: state.area ? [...state.area] : pending?.area ?? null,
        camera: manual.current ?? pending?.camera ?? null,
        visible: manual.current && state.visible ? [...state.visible] : pending?.visible,
      };
      try {
        sessionStorage.setItem(key, JSON.stringify(visit));
        const entry = event && articleKey(key);
        if (entry) {
          const detailTop = document.querySelector<HTMLElement>('[data-detail-scroll]')?.scrollTop;
          sessionStorage.setItem(entry, JSON.stringify({ ...visit, url: location.href, detailTop }));
        }
      } catch { /* Storage is optional. */ }
    };
    const beforeArticle = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest('a');
      if (!link || link.origin !== location.origin || !/^\/(en\/)?news(\/|$)/.test(link.pathname)
        || link.target === '_blank' || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      save(event);
    };
    document.addEventListener('click', beforeArticle, true);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('click', beforeArticle, true);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [ready, manual, pending]);

  return { magazineReturn: !!pending, preserveCamera: !!restored?.camera, resumeTop: restored?.top ?? 0 };
}

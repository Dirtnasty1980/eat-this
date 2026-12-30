'use client';

import { useEffect, useRef, useState, type ComponentProps, type MouseEvent } from 'react';
import { Link } from '@/i18n/navigation';
import styles from './MagazineLink.module.css';
// The first tap measures the fixed overlay synchronously. Only the animation code can wait.
import './MagazineOpen.module.css';
import './MagazineSheet.module.css';

type Props = Omit<ComponentProps<typeof Link>, 'href' | 'onClick' | 'prefetch'> & {
  /** `/news/<slug>` — the article the magazine opens on. */
  href: string;
  /** For a link without its own cover („Artikel lesen"): selector of the link that
   *  holds the cover to open. */
  coverFrom?: string;
  /** Only selected issues peek automatically on phones. */
  scrollPeek?: boolean;
};

const TOUCH = '(max-width: 599.98px) and (orientation: portrait) and (hover: none) and (prefers-reduced-motion: no-preference)';
const HOVER = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

function useMagazinePeek(slug: string, scrollPeek: boolean, requested: boolean) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!scrollPeek && !requested) return;
    const frame = ref.current?.querySelector<HTMLElement>('[data-magazine-cover]');
    const page = frame?.querySelector<HTMLElement>('[data-issue-preview]');
    if (!frame || !page) return;

    const touch = window.matchMedia(TOUCH);
    const hover = window.matchMedia(frame.closest('[data-home-issue]') ? HOVER + ' and (width < 1024px)' : HOVER);
    let observer: IntersectionObserver | undefined;
    let controller: AbortController | undefined;
    const prepare = (onScroll: boolean) => {
      controller = new AbortController();
      const { signal } = controller;
      void import('./magazinePeek').then(({ preparePeek }) => {
        if (!signal.aborted) return preparePeek(page, slug, signal, onScroll);
      }).catch(() => { /* Keep the ordinary cover and link on a network failure. */ });
    };
    const stop = () => {
      controller?.abort();
      observer?.disconnect();
    };
    const sync = () => {
      stop();
      if (requested && hover.matches) prepare(false);
      else if (scrollPeek && touch.matches && typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(([entry], current) => {
          if (!entry.isIntersecting) return;
          current.disconnect();
          prepare(true);
        }, { rootMargin: '360px 0px' });
        observer.observe(frame);
      }
    };
    sync();
    touch.addEventListener('change', sync);
    hover.addEventListener('change', sync);
    return () => {
      stop();
      touch.removeEventListener('change', sync);
      hover.removeEventListener('change', sync);
    };
  }, [slug, scrollPeek, requested]);
  return ref;
}

/**
 * Der Link um ein Heft (MagazineCover): ein Tipp schlägt das Heft auf und
 * landet im Artikel (lib/magazineOpen.ts). Was der Klick sonst bedeutet,
 * bleibt: neuer Tab mit Modifier, Mittelklick, und ein Klick, den schon jemand
 * abgefangen hat. Ohne Bewegung navigiert der Link wie jeder andere.
 *
 * Article data starts loading on pointer or keyboard intent, while the opening
 * animation runs. Merely displaying a shelf must not fetch all its articles.
 *
 * Navigiert wird am Ende vom Link selbst: ein zweiter, programmatischer Klick,
 * den dieser Handler durchlässt — so bleibt es Nexts eigene Navigation
 * (Prefetch, Scroll nach oben, Locale), ohne einen zweiten Weg daneben.
 */
export default function MagazineLink({ href, coverFrom, scrollPeek = false, children, className, onPointerEnter, onPointerDown, onFocus, ...rest }: Props) {
  const passOn = useRef(false);
  const [prefetch, setPrefetch] = useState(false);
  const slug = href.split('/').filter(Boolean).pop() ?? '';
  const [requested, setRequested] = useState(false);
  const ref = useMagazinePeek(slug, scrollPeek, requested);
  const active = useRef(true);
  const opening = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const prepare = () => {
    setPrefetch(true);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      void import('@/lib/magazineOpen').catch(() => {});
    }
  };

  const preview = () => {
    prepare();
    if (!coverFrom && window.matchMedia(HOVER).matches) setRequested(true);
  };

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (passOn.current) {
      passOn.current = false;
      return;
    }
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    setPrefetch(true);
    const anchor = event.currentTarget;
    const link = coverFrom ? document.querySelector<HTMLElement>(coverFrom) : anchor;
    const cover = link?.querySelector<HTMLElement>('[data-magazine-cover]');
    if (!link || !cover) return;
    // Auf dem Desktop führt das geschlossene Startseitenheft direkt zum Artikel.
    if (link.hasAttribute('data-home-issue') && window.matchMedia('(min-width: 1024px)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    event.preventDefault();
    if (opening.current) return;
    opening.current = true;
    const navigate = () => {
      if (!active.current || !anchor.isConnected) return;
      opening.current = false;
      passOn.current = true;
      anchor.click();
    };
    void import('@/lib/magazineOpen').then(({ openMagazine }) => {
      if (!active.current || !anchor.isConnected) return;
      const opened = openMagazine({ link, cover, slug, navigate });
      if (!opened) navigate();
    }).catch(navigate);
  };

  return (
    <Link
      {...rest}
      ref={ref}
      href={href}
      prefetch={prefetch ? null : false}
      onPointerEnter={(event) => { preview(); onPointerEnter?.(event); }}
      onPointerDown={(event) => { prepare(); onPointerDown?.(event); }}
      onFocus={(event) => { preview(); onFocus?.(event); }}
      onClick={onClick}
      className={[styles.link, className].filter(Boolean).join(' ')}
    >
      {children}
    </Link>
  );
}

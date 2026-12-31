'use client';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { useLocale } from 'next-intl';
import { whenImageReady } from '@/lib/dom/imageReady';
import {
  DEAL_IN_DELAY_MS,
  DEAL_IN_EASE,
  DEAL_IN_MS,
  DEAL_OUT_EASE,
  DEAL_OUT_MS,
  DEAL_TILT_DEG,
} from '@/lib/cardDeal';
import styles from './MustEatImageLightbox.module.css';
import ZoomCurtain from './ZoomCurtain';

export interface MustEatImageLightboxProps {
  imageUrl: string | null;
  alt: string;
  /** Bereits sichtbares Motiv, bis das große Bild dekodiert ist. */
  placeholderUrl?: string | null;
  // null = closed; setting it to a DOMRect opens the lightbox and the
  // card flies out from that rect. Reverting to null triggers exit which
  // animates back to the same origin rect.
  originRect: DOMRect | null;
  onClose: () => void;
  // Fires on the exact frame the fly-back clone unmounts. Callers that hide
  // the origin card while the clone is on screen reveal it here — a timer
  // would leave a gap where neither is visible (the slot blinks).
  onExitComplete?: () => void;
  // Called once the dynamically loaded clone is ready to render. Callers keep
  // the origin visible until this fires so a cold chunk load cannot leave an
  // empty slot.
  onOpenReady?: () => void;
  /** Der Auslöser, wenn Touch beim Öffnen den aktiven Fokus verändert. */
  restoreFocusTo?: HTMLElement | null;
  /* Blättern im geöffneten Zoom. Ohne diese Felder bleibt der Zoom, was er
     war: eine Karte, Tippen schließt. Der Aufrufer besitzt die Reihenfolge —
     er kennt seine Liste UND die Slots im Raster, aus denen die Karte
     zurückfliegt. */
  onPrev?: () => void;
  onNext?: () => void;
  prevFace?: string;
  nextFace?: string;
  hasPrev?: boolean;
  hasNext?: boolean;
  /** Zählstand für die Leiste, 1-basiert. */
  position?: { index: number; count: number };
  /* Ein Ausgang unter der Karte, als Slot, damit diese Komponente nicht weiß,
     wohin. Ohne ihn wäre der Zoom eine Sackgasse: Eine verdeckte Karte zeigte
     ihre Rückseite groß, und der einzige Weg weiter wäre Zumachen. Wer den Slot
     füllt, entscheidet auch, wann er erscheint. */
  action?: React.ReactNode;
}

interface InnerProps {
  imageUrl: string;
  alt: string;
  placeholderUrl?: string | null;
  originRect: DOMRect;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  prevFace?: string;
  nextFace?: string;
  hasPrev?: boolean;
  hasNext?: boolean;
  position?: { index: number; count: number };
  /** Platz im Stapel, der zu `imageUrl` gehört — gemeinsam mit dem Bild
   *  gesetzt, damit Wurf und Bild nie auseinanderlaufen. */
  pageIndex?: number;
  action?: React.ReactNode;
}

const SWIPE_PX = 60;
/** Neigung der Karte unter dem Finger, Grad je Pixel. */
const DRAG_TILT = 0.022;

// Open from origin, settle in centre with ease-out, pointer-driven 3D tilt,
// body scroll/touch locked. Click anywhere closes. Kein Glanz-Overlay: ein
// weisser Verlauf bleichte das Foto beim Kippen aus.
const Inner = memo(function Inner({
  imageUrl,
  alt,
  placeholderUrl,
  originRect,
  open,
  onClose,
  onClosed,
  onPrev,
  onNext,
  prevFace,
  nextFace,
  hasPrev = false,
  hasNext = false,
  position,
  pageIndex,
  action,
}: InnerProps) {
  const reducedMotion = useReducedMotion();
  const english = useLocale() === 'en';
  const canPage = Boolean((onPrev || onNext) && position && position.count > 1);
  const cardAspect = originRect.width / originRect.height;
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    reserve: 96,
    side: 24,
    sideControls: false,
  }));
  const maxW = Math.min(420, viewport.width - 2 * viewport.side);
  const maxH = Math.max(40, Math.min(viewport.height * (viewport.sideControls ? 1 : .78), viewport.height - 2 * viewport.reserve));
  const overlayW = Math.min(maxW, maxH * cardAspect);
  const screenCx = viewport.width / 2;
  const screenCy = viewport.height / 2;
  const slotCx = originRect.left + originRect.width / 2;
  const slotCy = originRect.top + originRect.height / 2;
  const fromX = slotCx - screenCx;
  const fromY = slotCy - screenCy;
  const fromScale = originRect.width / overlayW;
  const tiltZ = Math.max(-7, Math.min(7, fromX * 0.025));

  const cardRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Measure the actual controls and safe area again after rotation or a
  // browser-toolbar resize. Controls stay beside or below the centred card.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const measure = () => {
      const rect = dialog.getBoundingClientRect();
      const css = getComputedStyle(dialog);
      const controls = dialog.querySelectorAll<HTMLElement>(`.${styles.action}, .${styles.nav}`);
      const sideControls = css.getPropertyValue('--zoom-side-controls').trim() === '1';
      const reserve = sideControls
        ? Math.max(parseFloat(css.paddingTop), parseFloat(css.paddingBottom))
        : Math.max(24, ...Array.from(controls, el => rect.bottom - el.getBoundingClientRect().top + 16));
      const side = Math.max(
        parseFloat(css.paddingLeft), parseFloat(css.paddingRight),
        ...Array.from(controls, el => sideControls ? rect.right - el.getBoundingClientRect().left + 14 : 0)
      );
      const next = { width: rect.width, height: rect.height, reserve, sideControls, side };
      setViewport(current => current.width === next.width && current.height === next.height &&
        current.reserve === next.reserve && current.sideControls === next.sideControls && current.side === next.side ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dialog);
    dialog.querySelectorAll(`.${styles.action}, .${styles.nav}`).forEach(el => observer.observe(el));
    window.visualViewport?.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.visualViewport?.removeEventListener('resize', measure); };
  }, [action, canPage]);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const rotateXSpring = useSpring(useTransform(pointerY, [-0.5, 0.5], [12, -12]), {
    stiffness: 220,
    damping: 18,
  });
  const rotateYSpring = useSpring(useTransform(pointerX, [-0.5, 0.5], [-14, 14]), {
    stiffness: 220,
    damping: 18,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el || reducedMotion || draggingRef.current) return;
    /* Ein Finger, der eher waagerecht zieht, blättert — er kippt nicht. Sonst
       stand die Karte schon schief, bevor der Wisch als Wisch erkannt war. */
    const down = downRef.current;
    if (canPage && down && e.pointerType !== 'mouse') {
      if (Math.abs(e.clientX - down.x) >= Math.abs(e.clientY - down.y)) return;
    }
    const rect = el.getBoundingClientRect();
    pointerX.set((e.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((e.clientY - rect.top) / rect.height - 0.5);
  };
  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  useLayoutEffect(() => {
    dialogRef.current?.focus({ preventScroll: true });
  }, []);

  const [closing, setClosing] = useState(false);
  /* Der Zoom schließt auf Tippen; ein Wisch darf das nicht auslösen. Gemerkt
     wird der Anfasspunkt, und ob die letzte Geste ein Wisch war: Nach einem
     Zeiger-Wisch feuert der Browser trotzdem noch ein `click`.

     Die Geste hängt am Vorhang, nicht an der Karte: Auf dem Telefon fasst der
     Daumen beim Wischen oft neben die Karte, und ein Wisch, der auf dem Vorhang
     beginnt, muss genauso blättern. Das `click` der Karte steigt ohnehin zum
     Vorhang auf, ein Handler für beides. */
  const downRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);
  /* Waagerecht gezogen folgt die Karte dem Finger und neigt sich mit. Solange
     gezogen wird, ruht das 3D-Kippen, sonst flöge die Karte schief hinaus. */
  const draggingRef = useRef(false);
  const underCard = useRef<HTMLImageElement>(null);
  const dealX = useMotionValue(0);
  const dealScale = useMotionValue(1);
  const underScale = useTransform(dealX, value => .95 + Math.min(.05, Math.abs(value) / overlayW * .1));
  const dealRotate = useMotionValue(0);
  const springBack = () => {
    const back = { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const };
    void animate(dealX, 0, { ...back, onComplete: () => {
      if (underCard.current) underCard.current.hidden = true;
    } });
    void animate(dealRotate, 0, back);
    void animate(dealScale, 1, back);
  };
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.isPrimary === false || e.button !== 0) return;
    downRef.current = { x: e.clientX, y: e.clientY };
    swipedRef.current = false;
    draggingRef.current = false;
  };
  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const down = downRef.current;
    if (!canPage || !down || e.isPrimary === false) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    if (!draggingRef.current) {
      if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
      // Ein Gegenwisch zeigt den Nachbarn bereits unter dem Finger.
      if (leaving) setLeaving(null);
      draggingRef.current = true;
      swipedRef.current = true;
      if (e.pointerType === 'mouse' && e.buttons) e.currentTarget.setPointerCapture(e.pointerId);
      pointerX.set(0);
      pointerY.set(0);
      rotateXSpring.jump(0);
      rotateYSpring.jump(0);
    }
    if (reducedMotion) return;
    const available = dx < 0 ? hasNext : hasPrev;
    const face = dx < 0 ? nextFace : prevFace;
    const under = underCard.current;
    if (under) {
      if (available && face && under.getAttribute('src') !== face) under.src = face;
      under.hidden = !available || !face;
    }
    const offset = available ? dx : dx * .16;
    dealX.stop();
    dealRotate.stop();
    dealX.set(offset);
    dealRotate.set(offset * DRAG_TILT);
  };
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const down = downRef.current;
    if (e.isPrimary === false) return;
    const dragged = draggingRef.current;
    downRef.current = null;
    draggingRef.current = false;
    if (!canPage || !down) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    /* Waagerecht und weit genug: blaettern statt schliessen. Die Achsensperre
       verhindert, dass ein Daumen, der die Karte nur kippt, versehentlich
       weiterblaettert. Am Stapelende blaettert `page` nicht — der Wisch bleibt
       trotzdem ein Wisch und schliesst nichts, die Karte federt zurueck. */
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      swipedRef.current = true;
      page(dx < 0 ? 1 : -1);
    }
    // Bis das neue Bild dekodiert ist, gleitet die sichtbare Karte zurück.
    // Der Wechsel übernimmt die aktuelle Position und stoppt die Rückfahrt.
    if (dragged && !reducedMotion) springBack();
  };
  const handlePointerCancel = () => {
    downRef.current = null;
    if (draggingRef.current && !reducedMotion) springBack();
    draggingRef.current = false;
  };
  const handleWrapperClick = () => {
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    handleClose();
  };
  const dirRef = useRef(1);
  const page = useCallback(
    (d: number) => {
      if (d < 0 && hasPrev) {
        dirRef.current = -1;
        onPrev?.();
        return true;
      }
      if (d > 0 && hasNext) {
        dirRef.current = 1;
        onNext?.();
        return true;
      }
      return false;
    },
    [hasPrev, hasNext, onPrev, onNext]
  );
  // Flatten the pointer/gyro 3D-tilt before flying back — the springs would
  // otherwise hold the last tilt through the exit and the card lands skewed
  // against the flat origin card.
  const handleClose = useCallback(() => {
    if (closing) return;
    pointerX.set(0);
    pointerY.set(0);
    setClosing(true);
    onClose();
  }, [closing, onClose, pointerX, pointerY, setClosing]);

  // Calibrating gyroscope tilt on mobile — first event sets neutral so
  // the phone's resting orientation reads as 0,0. Same pointer values
  // feed the same springs so pointer + gyro compose without conflict.
  const gyroBaseRef = useRef<{ beta: number; gamma: number } | null>(null);
  useEffect(() => {
    if (reducedMotion) return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (draggingRef.current) return;
      if (e.beta === null || e.gamma === null) return;
      if (!gyroBaseRef.current) {
        gyroBaseRef.current = { beta: e.beta, gamma: e.gamma };
        return;
      }
      const dGamma = e.gamma - gyroBaseRef.current.gamma;
      const dBeta = e.beta - gyroBaseRef.current.beta;
      pointerX.set(Math.max(-0.5, Math.min(0.5, dGamma / 20)));
      pointerY.set(Math.max(-0.5, Math.min(0.5, dBeta / 20)));
    };
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation, true);
      gyroBaseRef.current = null;
    };
  }, [pointerX, pointerY, reducedMotion]);

  // Lock body scroll + touch so finger-drag tilts the card instead of
  // scrolling the page underneath. iOS Safari otherwise pans the map.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouchAction;
    };
  }, []);

  // Auch zwei verdeckte Karten mit derselben Rückseite sind zwei Seiten.
  const pageKey = pageIndex !== undefined ? String(pageIndex) : imageUrl;
  const [shown, setShown] = useState({ imageUrl, alt, key: pageKey, pageIndex });
  const [leaving, setLeaving] = useState<{
    id: number;
    imageUrl: string;
    fromX: number;
    fromRotate: number;
    toX: number;
    toRotate: number;
  } | null>(null);
  // Die schon dekodierte Detailansicht trägt den Wechsel, bis das Original bereit ist.
  const [preview, setPreview] = useState(() => placeholderUrl ? { imageUrl, placeholderUrl } : null);
  useEffect(() => {
    if (!preview) return;
    let cancelled = false;
    void whenImageReady(preview.imageUrl, 20_000).then(() => {
      if (!cancelled) setPreview(null);
    });
    return () => {
      cancelled = true;
    };
  }, [preview]);
  const showPlaceholder = preview && shown.imageUrl === preview.imageUrl;
  const displayImageUrl = showPlaceholder ? preview.placeholderUrl : shown.imageUrl;
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    if (pageKey === shown.key) {
      // Zurück zur sichtbaren Karte, während die andere noch lädt.
      if (!draggingRef.current && dealX.get() !== 0) {
        dealX.jump(0);
        dealRotate.jump(0);
        if (underCard.current) underCard.current.hidden = true;
      }
      return;
    }
    const sign = dirRef.current;
    let cancelled = false;
    const src = placeholderUrl || imageUrl;
    // Bei langsamen Bildern bleibt die vorige Karte sichtbar. Ein weiterer
    // Wisch oder Schließen verwirft den ausstehenden Wechsel.
    void whenImageReady(src, 20_000).then(() => {
      if (cancelled) return;
      if (underCard.current) underCard.current.hidden = true;
      dealX.stop();
      dealRotate.stop();
      dealScale.stop();
      setPreview(placeholderUrl ? { imageUrl, placeholderUrl } : null);
      setShown({ imageUrl, alt, key: pageKey, pageIndex });
      if (reducedMotion) {
        setLeaving(null);
        dealX.set(0);
        dealRotate.set(0);
        dealScale.set(1);
        return;
      }
      const out = (window.innerWidth + overlayW) / 2 + 48;
      const progress = Math.min(1, Math.abs(dealX.get()) / (overlayW * .5));
      setLeaving({
        id: performance.now(), imageUrl: displayImageUrl,
        fromX: dealX.get(), fromRotate: dealRotate.get(),
        toX: -sign * out, toRotate: -sign * DEAL_TILT_DEG,
      });
      dealX.set(0);
      dealRotate.set(0);
      dealScale.set(.95 + .05 * progress);
      void animate(dealScale, 1, {
        duration: DEAL_IN_MS / 1000, delay: DEAL_IN_DELAY_MS / 1000, ease: DEAL_IN_EASE,
      });
    });
    return () => { cancelled = true; };
  }, [open, pageKey, pageIndex, imageUrl, placeholderUrl, alt, shown.key, displayImageUrl, overlayW,
    dealX, dealRotate, dealScale, reducedMotion]);

  useLayoutEffect(() => {
    if (open) return;
    dealX.jump(0);
    dealRotate.jump(0);
    dealScale.jump(1);
    if (underCard.current) underCard.current.hidden = true;
    setLeaving(null);
  }, [open, dealX, dealRotate, dealScale]);

  // Escape closes; die Pfeiltasten blättern, wenn es etwas zu blättern gibt.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      else if (canPage && e.key === 'ArrowLeft') page(-1);
      else if (canPage && e.key === 'ArrowRight') page(1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [handleClose, canPage, page]);

  return (
    <motion.div
      ref={dialogRef}
      className={closing ? `${styles.wrapper} ${styles.closing}` : styles.wrapper}
      onClick={handleWrapperClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handleDragMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      role="dialog"
      aria-modal="true"
      aria-label={shown.alt || 'Must Eat'}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const focusable = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          ) ?? []
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (document.activeElement === dialogRef.current) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <ZoomCurtain className={styles.backdrop} />
      <button
        type="button"
        className={styles.close}
        aria-label={english ? 'Close enlarged view' : 'Großansicht schließen'}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          handleClose();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <motion.div
        ref={cardRef}
        className={styles.card}
        initial={{ x: fromX, y: fromY, scale: fromScale, rotateZ: tiltZ }}
        animate={
          open
            ? {
                x: 0,
                y: 0,
                scale: 1,
                rotateZ: 0,
                transition: { duration: reducedMotion ? 0 : 0.46, ease: [0.22, 1, 0.36, 1] },
              }
            : {
                x: fromX,
                y: fromY,
                scale: fromScale,
                rotateZ: 0,
                transition: { duration: reducedMotion ? 0 : 0.34, ease: [0.4, 0, 0.2, 1] },
              }
        }
        // No opacity fade on the way back — the card stays fully visible
        // until it has landed in its slot, then onExitComplete swaps in the
        // origin card on the same frame. A fade made it vanish mid-flight.
        onAnimationComplete={() => {
          if (!open) onClosed();
        }}
        style={{
          rotateX: rotateXSpring,
          rotateY: rotateYSpring,
          transformStyle: 'preserve-3d',
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {canPage && (
          <motion.img ref={underCard} className={styles.underCard} alt="" hidden
            draggable={false} style={{ scale: underScale }} />
        )}
        {leaving && (
          <motion.div
            key={leaving.id}
            className={`${styles.clip} ${styles.clipLeaving}`}
            style={{ width: overlayW, aspectRatio: cardAspect }}
            aria-hidden="true"
            initial={{ x: leaving.fromX, rotateZ: leaving.fromRotate }}
            animate={{ x: leaving.toX, rotateZ: leaving.toRotate }}
            transition={{ duration: DEAL_OUT_MS / 1000, ease: DEAL_OUT_EASE }}
            onAnimationComplete={() =>
              setLeaving((current) => (current?.id === leaving.id ? null : current))
            }
          >
            <img src={leaving.imageUrl} alt="" className={styles.image} />
          </motion.div>
        )}
        {/* Inner clip wrapper keeps the card's rounded shape while it deals. */}
        <motion.div
          className={styles.clip}
          // Reserve the card's full size while the next image loads: otherwise
          // the centred parent collapses and takes the leaving card down with it.
          style={{ width: overlayW, aspectRatio: cardAspect, x: dealX, rotateZ: dealRotate, scale: dealScale }}
        >
          {/* Ein eigenes <img> pro Karte — ein wiederverwendetes zeigt nach dem
              `src`-Wechsel weiter das alte Bild. */}
          {failedImageUrl === displayImageUrl ? (
            <div className={styles.imageFailure} role="status">
              <p>{english ? 'The card image could not be loaded.' : 'Das Kartenbild konnte nicht geladen werden.'}</p>
              <button type="button" className="et-btn et-btn-alt et-btn-sm" onClick={(event) => {
                event.stopPropagation();
                setFailedImageUrl(null);
              }}>{english ? 'Try again' : 'Erneut versuchen'}</button>
            </div>
          ) : (
            <img
              key={showPlaceholder ? `${shown.key}:placeholder` : shown.key}
              src={displayImageUrl}
              alt={shown.alt}
              className={styles.image}
              onError={(event) => {
                const image = event.currentTarget;
                if (image.dataset.retried) {
                  setFailedImageUrl(displayImageUrl);
                  return;
                }
                image.dataset.retried = 'true';
                const separator = displayImageUrl.includes('?') ? '&' : '?';
                image.src = `${displayImageUrl}${separator}retry=1`;
              }}
            />
          )}
        </motion.div>
      </motion.div>

      {/* Der Ausgang, wenn der Aufrufer einen mitgibt. Wie die Blaetterleiste
          schluckt er seine eigenen Zeiger-Ereignisse: der Vorhang darunter
          schliesst den Zoom, und ein Wisch, der auf dem Knopf beginnt, darf
          nicht blaettern. */}
      {action && (
        <div
          className={styles.action}
          onClick={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {action}
        </div>
      )}

      {/* Dieselbe Leiste wie in der Foto-Galerie: ein Pfeil, der Stand, ein
          Pfeil. Sie schluckt ihre eigenen Klicks — der Vorhang darunter
          schliesst den Zoom. */}
      {canPage && position && position.count > 1 && (
        <div
          className={styles.nav}
          onClick={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={styles.navBtn}
            aria-label={english ? 'Previous card' : 'Vorherige Karte'}
            disabled={!hasPrev}
            onClick={(e) => {
              e.stopPropagation();
              page(-1);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M19 12H5m6-6-6 6 6 6" />
            </svg>
          </button>
          <span className={styles.counter} aria-live="polite">
            {shown.pageIndex ?? position.index} / {position.count}
          </span>
          <button
            type="button"
            className={styles.navBtn}
            aria-label={english ? 'Next card' : 'Nächste Karte'}
            disabled={!hasNext}
            onClick={(e) => {
              e.stopPropagation();
              page(1);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </div>
      )}
    </motion.div>
  );
});

export default function MustEatImageLightbox({
  imageUrl,
  alt,
  placeholderUrl,
  originRect,
  onClose,
  onExitComplete,
  onOpenReady,
  restoreFocusTo,
  onPrev,
  onNext,
  prevFace,
  nextFace,
  hasPrev,
  hasNext,
  position,
  action,
}: MustEatImageLightboxProps) {
  const [mounted, setMounted] = useState(false);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const openingRef = useRef(false);
  const [rendered, setRendered] = useState<{
    imageUrl: string;
    alt: string;
    placeholderUrl?: string | null;
    originRect: DOMRect;
    open: boolean;
    pageIndex?: number;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    // The first client commit still returns null while the portal target is
    // being established. Keep the origin visible until the same commit that
    // can render the clone; otherwise a cold import produces a one-frame gap.
    if (!mounted) return;

    if (originRect && imageUrl) {
      if (!openingRef.current) {
        restoreFocusRef.current = restoreFocusTo ??
          (document.activeElement instanceof HTMLElement ? document.activeElement : null);
        openingRef.current = true;
      }
      setRendered({
        imageUrl,
        alt,
        placeholderUrl,
        originRect,
        open: true,
        pageIndex: position?.index,
      });
      onOpenReady?.();
      return;
    }
    // An unlocked ID can briefly outlive its hydrated private fields while
    // map data refreshes. Never create an image clone without a real source.
    if (originRect) return;
    setRendered((current) => (current ? { ...current, open: false } : null));
  }, [alt, imageUrl, placeholderUrl, mounted, onOpenReady, originRect, position?.index, restoreFocusTo]);

  if (!mounted) return null;

  return createPortal(
    rendered && (
      <Inner
        key="must-eat-lightbox"
        imageUrl={rendered.imageUrl}
        alt={rendered.alt}
        placeholderUrl={rendered.placeholderUrl}
        originRect={rendered.originRect}
        open={rendered.open}
        onPrev={onPrev}
        onNext={onNext}
        prevFace={prevFace}
        nextFace={nextFace}
        hasPrev={hasPrev}
        hasNext={hasNext}
        position={position}
        pageIndex={rendered.pageIndex}
        action={action}
        onClose={onClose}
        onClosed={() => {
          setRendered(null);
          openingRef.current = false;
          onExitComplete?.();
          const restoreTarget = restoreFocusRef.current;
          restoreFocusRef.current = null;
          window.requestAnimationFrame(() => restoreTarget?.focus({ preventScroll: true }));
        }}
      />
    ),
    document.body
  );
}

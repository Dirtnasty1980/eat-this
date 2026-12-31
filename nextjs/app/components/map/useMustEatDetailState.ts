'use client';
import { useCallback, useRef, useState } from 'react';
import { haversineDistance, type UserLocation } from '@/lib/map';
import type { UserLocationError } from '@/lib/map/useUserLocation';
import type { MapMustEat } from '@/lib/types';
import { MustEatRevealError } from '@/lib/map/mustEatRevealError';
import { trackEvent } from '@/lib/analytics';
import { GUEST_SHAKE_MS, prefersReducedMotion } from '@/lib/guestCardShake';

export const UNLOCK_RADIUS_METERS = 50;

/** What the server said about the reveal the stage is waiting on. */
export type RevealStatus = 'pending' | 'ok' | 'failed';

interface Args {
  mustEat: MapMustEat;
  userLocation: UserLocation | null;
  /** Persist the unlock and report whether the server returned the full card. */
  onUnlock: () => Promise<boolean>;
  // Anon visitors must not enter the reveal-overlay path — the overlay
  // doesn't (and shouldn't) advance phases without a signed-in user. An
  // in-range guest tap routes to login instead (see onRequireLogin).
  isAuthed: boolean;
  // Guest within the unlock radius taps the card → login gate ("want this
  // Must Eat in your deck? log in"). Out-of-range taps keep the shake.
  onRequireLogin?: () => void;
  // Demo mode (?revealdemo): play the reveal animation on tap regardless of
  // distance/auth, with no unlock side effects — lets the look be reviewed
  // without physically walking into a 50 m radius.
  demo?: boolean;
  /** The map's shared geolocation error, so a covered card can tell "we have
   *  no idea where you are" apart from "you told the browser no". */
  locationError?: UserLocationError | null;
  /** Ask for the position — the same call the locate FAB fires. */
  onRequestLocation?: () => void;
  /** The browser has said no. Asking again is dead UI, so the tap raises the
   *  same notice the map and the home page show for a denied permission
   *  (NotificationToast) — the card itself stays a card. */
  onLocationBlocked?: () => void;
}

export function useMustEatDetailState({
  mustEat,
  userLocation,
  onUnlock,
  isAuthed,
  onRequireLogin,
  demo,
  locationError,
  onRequestLocation,
  onLocationBlocked,
}: Args) {
  const distance = userLocation
    ? haversineDistance(
        userLocation.lat,
        userLocation.lng,
        mustEat.restaurant.lat,
        mustEat.restaurant.lng
      )
    : null;

  // In demo the card is always tappable, so it reads as "ready" and wiggles
  // invitingly even without a location fix.
  const canUnlock = demo || (distance !== null && distance <= UNLOCK_RADIUS_METERS);

  /* No fix means this card cannot say ANYTHING about proximity — not that the
     visitor is far away. Treated as its own state so the copy stops guessing.
     Demo is excluded: there the card is unconditionally tappable by design. */
  const needsLocation = !demo && distance === null;
  /* A denial is final for this origin until the visitor changes it in browser
     settings, so re-asking is dead UI. Split out so the card can point at the
     one place that still works. */
  const locationDenied = needsLocation && locationError === 'denied';

  // Vibration ramps from a small idle baseline (0.18 - always perceptible)
  // up to 1.0 right on top of the restaurant. Under UNLOCK_RADIUS_METERS
  // it's unlockable. Demo pins it near the top so the wiggle is obvious.
  const vibrateIntensity = demo
    ? 0.9
    : distance === null
      ? 0.18
      : Math.max(0.18, Math.min(1, 1 - distance / 500));

  /* No fix, and nothing standing in the way of asking for one. This card is not
     "too far" — the app does not know where the visitor is, and a shake would
     tell them nothing. Asking is a deliberate gesture (the card tap or the chip
     under it): the payoff is on screen and the ask is unmistakable, which is
     what keeps a first-paint prompt (and the permanent "Don't Allow" it
     collects) off the map. Null once the browser has said no — re-asking is
     dead UI then. */
  const canRequestLocation = needsLocation && !locationDenied && Boolean(onRequestLocation);
  const requestLocation = useCallback(() => {
    trackEvent('must_eat_reveal_attempt', {
      must_eat_id: mustEat._id,
      restaurant_id: mustEat.restaurant._id,
      result: 'location_requested',
      distance_meters: -1,
    });
    onRequestLocation?.();
  }, [mustEat._id, mustEat.restaurant._id, onRequestLocation]);

  const [tapping, setTapping] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    id: string;
    reason: MustEatRevealError['reason'] | 'unknown';
  } | null>(null);
  const unlockingRef = useRef(false);
  const currentMustEatIdRef = useRef(mustEat._id);
  currentMustEatIdRef.current = mustEat._id;
  const unlocking = unlockingId === mustEat._id;
  const unlockError = failure?.id === mustEat._id ? failure.reason : null;

  // While `revealOrigin` is set, the body-portaled overlay takes over the
  // unlock moment — the inline locked card is hidden so it visually morphs
  // into the overlay instead of duplicating it.
  /* Die Bühne geht mit dem Tipp auf, nicht erst mit der Antwort des Servers:
     Die Wartezeit ist der Moment, in dem die Karte zittert und Licht unter ihr
     hervorsickert. Ein Text im Namensfeld stünde nur so lange wie der Request,
     also als Aufblitzen. Die Bühne wartet auf `revealStatus`: 'ok' dreht die
     Karte um, 'failed' legt sie verdeckt zurück. */
  const [revealOrigin, setRevealOrigin] = useState<DOMRect | null>(null);
  const [revealStatus, setRevealStatus] = useState<RevealStatus>('pending');

  const handleCardClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    // Demo: play the animation only, no unlock/persist side effects.
    if (demo) {
      setRevealStatus('ok');
      setRevealOrigin(e.currentTarget.getBoundingClientRect());
      return;
    }
    /* Ohne Konto ist der Tipp auf einen Rücken die Frage „was liegt darunter?",
       und die Antwort ist die Anmeldung, nicht der Standort. Die Rücken liegen
       für Gäste überall auf der Map, als Anlass, sich ein Konto zu holen (siehe
       composeAccountSurface). */
    if (!isAuthed && onRequireLogin) {
      trackEvent('must_eat_reveal_attempt', {
        must_eat_id: mustEat._id,
        restaurant_id: mustEat.restaurant._id,
        result: 'login_required',
        distance_meters: distance === null ? -1 : Math.round(distance),
      });
      /* Erst zittert die Karte, dann geht das Formular auf. Derselbe Shake wie
         der vergebliche Tipp mit Konto (.mustEatCardTapping): Die Karte
         antwortet auf die Berührung, bevor das Modal sie verdeckt. Ohne
         Bewegung (reduced motion) wäre die Wartezeit ein toter Moment, also
         öffnet das Formular dann sofort. Ein zweiter Tipp während des Zitterns
         startet nichts doppelt. */
      if (prefersReducedMotion()) {
        onRequireLogin();
        return;
      }
      if (tapping) return;
      setTapping(true);
      window.setTimeout(() => {
        setTapping(false);
        onRequireLogin();
      }, GUEST_SHAKE_MS);
      return;
    }
    if (canUnlock && isAuthed) {
      if (unlockingRef.current) return;
      unlockingRef.current = true;
      const mustEatId = mustEat._id;
      setUnlockingId(mustEatId);
      setFailure(null);
      setRevealStatus('pending');
      setRevealOrigin(e.currentTarget.getBoundingClientRect());
      try {
        const persisted = await onUnlock();
        // Paging can replace the selected card while the request is in flight.
        // Never flip the old card's stage onto a new detail.
        if (currentMustEatIdRef.current !== mustEatId) {
          setRevealOrigin(null);
          return;
        }
        if (!persisted) throw new Error('Must Eat unlock was not persisted');
        trackEvent('must_eat_reveal_attempt', {
          must_eat_id: mustEatId,
          restaurant_id: mustEat.restaurant._id,
          result: 'unlocked',
          distance_meters: distance === null ? -1 : Math.round(distance),
        });
        setRevealStatus('ok');
      } catch (error) {
        if (currentMustEatIdRef.current !== mustEatId) {
          setRevealOrigin(null);
          return;
        }
        trackEvent('must_eat_reveal_attempt', {
          must_eat_id: mustEatId,
          restaurant_id: mustEat.restaurant._id,
          result: 'failed',
          distance_meters: distance === null ? -1 : Math.round(distance),
        });
        setFailure({
          id: mustEatId,
          reason: error instanceof MustEatRevealError ? error.reason : 'unknown',
        });
        setRevealStatus('failed');
      } finally {
        unlockingRef.current = false;
        setUnlockingId((activeId) => (activeId === mustEatId ? null : activeId));
      }
      return;
    }
    if (canRequestLocation) {
      requestLocation();
      return;
    }
    trackEvent('must_eat_reveal_attempt', {
      must_eat_id: mustEat._id,
      restaurant_id: mustEat.restaurant._id,
      result: distance === null ? 'location_missing' : 'too_far',
      distance_meters: distance === null ? -1 : Math.round(distance),
    });
    /* Denied: the shake alone said "no" without saying why. The notice names
       the blocker and the one place that can still change it. */
    if (locationDenied) onLocationBlocked?.();
    setTapping(true);
    window.setTimeout(() => setTapping(false), 600);
  };
  const handleRevealDone = () => setRevealOrigin(null);

  // Click-to-zoom on the unlocked card. Origin rect lets the lightbox fly out
  // from where the card sat and back to that exact spot on close.
  const [zoomRect, setZoomRect] = useState<DOMRect | null>(null);
  // True from open through the fly-back exit (until the lightbox clone
  // unmounts via onExitComplete). The detail hides the origin card the whole
  // time so it never shows doubled (zoom-clone + static slot card at once).
  const [zoomActive, setZoomActive] = useState(false);
  const zoomActiveRef = useRef(false);
  const handleCardZoom = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!mustEat.image || zoomActiveRef.current) return;
    zoomActiveRef.current = true;
    // Fetch the original alongside the lazy zoom module. The lightbox
    // keeps the detail face visible until the original has decoded.
    new Image().src = mustEat.image;
    setZoomRect(e.currentTarget.getBoundingClientRect());
  };
  // A cold dynamic import can take a moment. Keep the inline card visible
  // until the lightbox clone has actually mounted, then swap them atomically.
  const handleZoomReady = useCallback(() => setZoomActive(true), []);
  const handleZoomClose = () => setZoomRect(null);
  const handleZoomExitComplete = () => {
    zoomActiveRef.current = false;
    setZoomActive(false);
  };

  return {
    distance,
    canUnlock,
    needsLocation,
    locationDenied,
    /** The chip's handler — null once asking is pointless (denied, or no way
     *  to ask), so the chip renders as a plain status then. */
    requestLocation: canRequestLocation ? requestLocation : null,
    vibrateIntensity,
    tapping,
    unlocking,
    unlockError,
    revealOrigin,
    revealStatus,
    zoomRect,
    zoomActive,
    handleCardClick,
    handleRevealDone,
    handleCardZoom,
    handleZoomReady,
    handleZoomClose,
    handleZoomExitComplete,
  };
}

export type MustEatDetailState = ReturnType<typeof useMustEatDetailState>;

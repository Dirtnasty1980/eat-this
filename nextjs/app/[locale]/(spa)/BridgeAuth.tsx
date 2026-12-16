'use client';

/**
 * Renders the login modal portal and synchronizes the resolved auth state.
 * Modal open/close state lives in LoginModalContext; this component only
 * consumes it. Triggers call useLoginModal().open(reason?) — the reason is
 * what the guest reached for, and the panel shows exactly that:
 *
 *   BurgerDrawer, MustEatsOnboarding,
 *   RestaurantDetail (starter-pack banner)   no reason → the Starter Pack
 *   MustEatDetail, HubMustEatsTeaser,
 *   MustEatsOnboarding (map must-eat detail) { kind: 'card' } → the tapped card
 *   useFavorites                             { kind: 'heart' } → the spot
 *
 * SiteNav does not open the modal — it has no login affordance at all.
 *
 * Aus dem Grund folgt die Absicht (`intent`): das Herz, das der Tap vergeben
 * wollte, oder die Karte, die offen im Pack liegen soll. LoginPanel haengt sie
 * an die Continue-URL des Magic-Links, pendingHeart/pendingStarterCard loesen
 * sie ein. Die Karte merkt sich LoginModalContext beim Oeffnen selbst, das
 * Herz useFavorites.
 *
 * - localStorage._authHint: read by the inline CRITICAL_BOOTSTRAP in
 *   [locale]/layout.tsx only to set html[data-auth] before paint. The
 *   bootstrap never changes React-owned text, because the hint may be stale.
 * - #loginBtn DOM sync: after hydration, the burger drawer's login button
 *   text and class update with the verified Firebase auth state.
 */

import { useEffect, useRef } from 'react';
import { useDialogViewport } from '@/lib/useDialogViewport';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { useAuth, useLoginModal } from '@/lib/auth';
import { useTranslation } from '@/lib/i18n';
import LoginModalBarLock from '@/app/components/LoginModalBarLock';
import modalStyles from '@/app/components/LoginModalOverlay.module.css';

const LoginPanel = dynamic(() => import('@/app/components/LoginPanel'), { ssr: false });

export default function BridgeAuth() {
  const { user, loading } = useAuth();
  const { t } = useTranslation();
  const { isOpen: loginOpen, close: closeLogin } = useLoginModal();
  const overlayRef = useRef<HTMLDivElement>(null);
  useDialogViewport(overlayRef, loginOpen);

  // Close as soon as Firebase confirms the account. AuthContext announces
  // successful Google sign-in independently of this modal's lifetime.
  useEffect(() => {
    if (loading || !user || !loginOpen) return;
    closeLogin();
  }, [user, loading, loginOpen, closeLogin]);

  // Scroll lock + iOS bar recolor live in <LoginModalBarLock /> inside the
  // overlay (single owner — a second snapshot-restore lock here raced with
  // the closing burger drawer and left the page scroll-locked).

  // Sync auth state into the login button + the _authHint localStorage that
  // the pre-hydration bootstrap reads.
  useEffect(() => {
    if (loading) return;

    const loginBtn = document.getElementById('loginBtn');
    const loginSpan = loginBtn?.querySelector('span');

    if (user) {
      /* Ein Magic-Link-Konto hat bis zur Namensseite der Tour keinen Namen —
         dann der Teil vor dem @, nie die ganze Adresse (wie HubHeroCopy). */
      const firstName =
        (user.displayName ?? '').trim().split(/\s+/)[0] ||
        (user.email ?? '').split('@')[0] ||
        t('footer.signIn');
      loginBtn?.classList.add('logged-in');
      if (loginSpan) loginSpan.textContent = t('burger.profile');
      // Keep the pre-paint flag accurate once auth actually resolves (the
      // bootstrap only guesses from the possibly-stale _authHint).
      document.documentElement.setAttribute('data-auth', '1');
      try {
        const cachedAvatar = Number(localStorage.getItem(`eatthis_avatar_${user.uid}`));
        const avatar =
          cachedAvatar === 1 || cachedAvatar === 2 || cachedAvatar === 3 ? cachedAvatar : null;
        localStorage.setItem(
          '_authHint',
          JSON.stringify({ n: firstName, u: user.uid, ...(avatar ? { a: avatar } : {}) })
        );
      } catch {}
    } else {
      loginBtn?.classList.remove('logged-in');
      if (loginSpan) loginSpan.textContent = t('footer.signIn');
      document.documentElement.removeAttribute('data-auth');
      try {
        localStorage.removeItem('_authHint');
      } catch {}
    }
  }, [user, loading, t]);

  return loginOpen
    ? createPortal(
        <div
          ref={overlayRef}
          data-first-pack=""
          className={modalStyles.overlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLogin();
          }}
        >
          {/* Recolors the iOS bottom-URL-bar zone while the modal is open. */}
          <LoginModalBarLock />
          <LoginPanel firstPack onBack={closeLogin} />
        </div>,
        document.body
      )
    : null;
}

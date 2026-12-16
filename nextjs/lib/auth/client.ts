import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getAdditionalUserInfo,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import * as Sentry from '@/lib/sentry/client-reporting';
import { describeGoogleSignInError } from './googleSignInError';
import { announceSignedIn } from './afterSignIn';
import { trackEvent } from '@/lib/analytics';

export { auth };
export { warmGooglePopup } from './googlePopupWarmup';
export { onIdTokenChanged, signOut, updateProfile } from 'firebase/auth';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Firebase checks its session marker first. Only a pending redirect needs the iframe.
export async function finishGoogleRedirect() {
  try {
    const result = await getRedirectResult(auth, browserPopupRedirectResolver);
    if (result?.user) {
      trackEvent(getAdditionalUserInfo(result)?.isNewUser ? 'sign_up' : 'login', { method: 'google' });
      announceSignedIn();
    }
  } catch (error) {
    const { code, benign } = describeGoogleSignInError(error);
    Sentry.captureException(error, {
      level: benign ? 'warning' : 'error',
      tags: { auth_flow: 'google_redirect', auth_error_code: code },
    });
    console.warn('[auth] Google redirect result failed:', code, error);
  }
}

export async function signInWithGoogle(options?: { returnTo?: string }) {
  try {
    // The resolver is passed here rather than baked into the auth instance:
    // it drags in Google's gapi iframe, which must not load for visitors who
    // never sign in (see lib/firebase/config.ts).
    const credential = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    trackEvent(getAdditionalUserInfo(credential)?.isNewUser ? 'sign_up' : 'login', {
      method: 'google',
    });
    announceSignedIn();
    return;
  } catch (error) {
    /* Reported here rather than at the two call sites: a Google sign-in that
       fails silently leaves no trace otherwise. The code goes in as a tag. */
    const { code, benign, blocked } = describeGoogleSignInError(error);

    if (blocked) {
      /* Der Browser hat das Fenster nicht aufgehen lassen. Auf iOS Safari ist
         das häufig: `window.open` geht nur im Klick-Task, und
         `signInWithPopup` wartet vorher auf Googles Iframe-Helfer. Das
         Vorwärmen (googlePopupWarmup.ts) verkürzt das nur. Eine Navigation
         braucht keine Nutzer-Aktivierung, also schalten wir selbst auf den
         Redirect um. */
      Sentry.captureMessage('Google-Popup geblockt — Wechsel auf Redirect', {
        level: 'info',
        tags: { auth_flow: 'google_popup', auth_error_code: code, auth_fallback: 'redirect' },
        extra: { host: window.location.host },
      });
      /* Der Redirect kehrt zur AKTUELLEN Adresse zurueck — mitsamt dem, was
           der Aufrufer als `returnTo` mitgibt (etwa `?r=<slug>`, damit der
           offene Spot nach der Rueckkehr wieder offen ist). */
      if (options?.returnTo) window.history.replaceState(null, '', options.returnTo);
      try {
        await signInWithRedirect(auth, googleProvider, browserPopupRedirectResolver);
        return;
      } catch (redirectError) {
        const { code: redirectCode } = describeGoogleSignInError(redirectError);
        Sentry.captureException(redirectError, {
          level: 'error',
          tags: { auth_flow: 'google_redirect', auth_error_code: redirectCode },
          extra: { authDomain: auth.app.options.authDomain, host: window.location.host },
        });
        console.warn('[auth] Google redirect failed:', redirectCode, redirectError);
        throw redirectError;
      }
    }

    /* Immer melden, auch den Abbruch, nur leiser: `benign` entscheidet, ob
       der Leser eine Meldung sieht, nicht ob wir eine bekommen. Ein
       zugegangenes Fenster sieht gleich aus, ob es der Leser war oder die
       Übergabe. */
    Sentry.captureException(error, {
      level: benign ? 'warning' : 'error',
      tags: { auth_flow: 'google_popup', auth_error_code: code, auth_benign: String(benign) },
      extra: {
        authDomain: auth.app.options.authDomain,
        appName: auth.app.name,
        host: window.location.host,
      },
    });
    // Auch in der Konsole, damit man es ohne Umweg über Sentry sieht.
    console.warn('[auth] Google sign-in failed:', code, error);
    throw error;
  }
}

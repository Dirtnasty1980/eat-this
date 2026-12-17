'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';

import { LoginModalProvider } from '@/lib/auth/LoginModalContext';
import { useDialogViewport } from '@/lib/useDialogViewport';
import { starterCover } from '@/lib/starter-pack';
import { applyTheme, themePreference } from '@/lib/theme';
import type { EmailLinkState } from '@/app/components/EmailLinkSignIn';
import LoginPanel from '@/app/components/LoginPanel';
import EmailLinkSignInPanel from '@/app/components/EmailLinkSignInPanel';
import SignInRewardPanel from '@/app/components/SignInRewardPanel';
import ProfileAlbum from '@/app/components/profile/ProfileAlbum';
import { avatarSrc } from '@/app/components/avatarChoices';
import type { AvatarChoice } from '@/lib/firebase/useUserProfile';
import overlay from '@/app/components/LoginModalOverlay.module.css';
import styles from './Preview.module.css';
import type { PreviewCard } from './samples';

function confirmation(address: string): EmailLinkState {
  return { kind: 'confirm', email: address || 'mika@example.com', busy: false, error: false };
}

export default function Preview({
  step = 'login',
  variant,
  theme,
  mail,
  samples,
}: {
  step?: string;
  variant: 'a' | 'b';
  theme?: string;
  mail: string;
  samples: PreviewCard[];
}) {
  const en = useLocale() === 'en';
  const [page, setPage] = useState(step);
  const [design, setDesign] = useState(variant);
  const [ready, setReady] = useState(false);
  const [address, setAddress] = useState('');
  const [coverIndex, setCoverIndex] = useState(0);
  const [name, setName] = useState('Mika');
  const [avatar, setAvatar] = useState<AvatarChoice>(2);
  const [email, setEmail] = useState<EmailLinkState | null>(
    step === 'confirm'
      ? confirmation('')
      : step === 'expired'
        ? { kind: 'expired' }
        : step === 'address'
          ? { kind: 'needs-email', email: '', busy: false, error: null }
          : null
  );
  const modal = useRef<HTMLDivElement>(null);
  useDialogViewport(modal, page === 'login' && ready);
  useEffect(() => {
    setReady(true);
    const original = themePreference();
    if (theme === 'dark' || theme === 'light') {
      applyTheme(theme);
      return () => applyTheme(original);
    }
  }, [theme]);
  // Der Link funktioniert auch, wenn die Bilder im Postfach noch laden.
  useEffect(() => {
    if (page !== 'mail') return;
    const accept = () => {
      if (window.location.hash !== '#confirm') return;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setEmail(confirmation(address));
      setPage('confirm');
    };
    window.addEventListener('hashchange', accept);
    return () => window.removeEventListener('hashchange', accept);
  }, [page, address]);
  if (!ready) return null;
  function confirm() {
    setEmail(confirmation(address));
    setPage('confirm');
  }
  function login() {
    setCoverIndex(0);
    setAddress('');
    setEmail(null);
    setPage('login');
  }
  const overview = () => setPage('overview');
  if (page === 'login')
    return (
      <LoginModalProvider>
        <div
          className={overlay.overlay}
          data-first-pack={design === 'b' ? '' : undefined}
          ref={modal}
        >
          <LoginPanel
            onBack={overview}
            firstPack={design === 'b'}
            preview={{
              mail: {
                state: address ? 'sent' : 'idle',
                sendLink: async (value) => setAddress(value),
                reset: () => setAddress(''),
                errorMessage: '',
              },
              google: {
                phase: 'idle',
                note: null,
                noteKey: null,
                prepare: () => {},
                start: async () => setPage('google'),
              },
              openInbox: () => setPage('mail'),
            }}
          />
        </div>
      </LoginModalProvider>
    );
  if (page === 'mail')
    return (
      <iframe
        className={styles.mail}
        srcDoc={mail.replace(/<a\b[^>]*href="#confirm"[^>]*>/g, (tag) =>
          tag.replace(/ target="[^"]*"/g, '').replace('<a ', '<a target="_parent" ')
        )}
        title={en ? 'Demo email' : 'Demo-Mail'}
      />
    );
  if (email)
    return (
      <EmailLinkSignInPanel
        state={email}
        setState={setEmail}
        claimingCard={false}
        signIn={async () => {
          setEmail(null);
          setPage('identity');
        }}
        close={() => {
          setEmail(null);
          overview();
        }}
        retry={login}
      />
    );
  if (page === 'overview')
    return (
      <main className={`homeV2 ${styles.overview}`}>
        <h1>Onboarding</h1>
        <p>
          {en
            ? 'Local preview without sending email or saving data.'
            : 'Lokale Vorschau ohne Mailversand und ohne Speicherung.'}
        </p>
        <div className={styles.logins}>
          {(['a', 'b'] as const).map((id) => (
            <button
              type="button"
              className="et-btn"
              key={id}
              onClick={() => {
                setDesign(id);
                const url = new URL(window.location.href);
                url.searchParams.delete('step');
                url.searchParams.set('variant', id);
                window.history.replaceState(null, '', url);
                login();
              }}
            >
              {en ? 'Sign in' : 'Anmeldung'} {id.toUpperCase()}
            </button>
          ))}
        </div>
        {Object.entries(
          en
            ? {
                mail: 'Email',
                confirm: 'Confirm sign-in',
                address: 'Other browser',
                expired: 'Expired link',
                google: 'Your profile',
                pack: 'Starter Pack',
                cards: 'Cards',
                deck: 'Deck',
              }
            : {
                mail: 'Mail',
                confirm: 'Anmeldung bestätigen',
                address: 'Anderer Browser',
                expired: 'Abgelaufener Link',
                google: 'Dein Profil',
                pack: 'Starter Pack',
                cards: 'Karten',
                deck: 'Deck',
              }
        ).map(([id, title]) => (
          <button
            key={id}
            onClick={() => {
              if (id === 'confirm') return confirm();
              if (id === 'address')
                setEmail({ kind: 'needs-email', email: '', busy: false, error: null });
              if (id === 'expired') setEmail({ kind: 'expired' });
              setPage(id);
            }}
            className="et-btn et-btn-alt"
          >
            {title}
          </button>
        ))}
      </main>
    );
  const items = samples.map(({ image, dish, spot }, i) => ({
    _id: 'sample-' + i,
    image,
    order: i + 1,
    dish,
    restaurant: { _id: 'sample-' + i, slug: '', name: spot, lat: 0, lng: 0 },
  }));
  return (
    <>
      {page !== 'deck' && (
        <SignInRewardPanel
          cards={[]}
          chooseCover={setCoverIndex}
          labels={{}}
          preview={{
            identity: page === 'returning' ? null : { name: page === 'identity' ? '' : 'Mika' },
            faces: samples.map((s) => s.image),
            labels: samples.map((s) => s.dish + ', ' + s.spot),
            step: page === 'pack' || page === 'cards' ? page : undefined,
            finish: (n, a) => {
              setName(n);
              setAvatar(a);
              setPage('deck');
            },
          }}
        />
      )}
      {page === 'deck' && (
        <main className={`homeV2 ${styles.deck}`} data-red-sheet>
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={avatarSrc(avatar)} width={50} height={58} alt="" />
            <button className="et-btn et-btn-sm et-btn-text" onClick={overview}>
              {en ? 'All screens' : 'Alle Screens'}
            </button>
            <button className="et-btn et-btn-sm" onClick={login}>
              {en ? 'Start over' : 'Von vorne'}
            </button>
          </div>
          <ProfileAlbum
            coverFaces={starterCover(
              samples.map((s) => s.image),
              coverIndex
            )}
            mustEats={items}
            faceUpIds={new Set(items.map((item) => item._id))}
            name={name}
            countReady
          />
        </main>
      )}
    </>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useLoginModal } from '@/lib/auth';
import { trackEvent } from '@/lib/analytics';
import { useDialogFocus } from '@/lib/useDialogFocus';
import WelcomeHeader from './WelcomeHeader';
import LoginBoard, { LoginSceneArt, LoginForm, type LoginControls } from './LoginBoard';
import styles from './LoginPanel.module.css';

interface LoginPanelProps {
  onBack: () => void;
  preview?: LoginControls;
  firstPack?: boolean;
}

/**
 * Das Anmelde-Modal: LoginBoard über der Seite,
 * auf der die Anmeldung angefangen hat.
 *
 * Das Bild zeigt immer das Starter Pack. Anlass und Login-Intent bleiben
 * für Texte und die Aktion nach der Anmeldung erhalten.
 */
export default function LoginPanel({ onBack, preview, firstPack = false }: LoginPanelProps) {
  const t = useTranslations('modals.login');
  const { reason, intent } = useLoginModal();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement>(null);
  useDialogFocus(true, panelRef, triggerRef);

  useEffect(() => {
    // Beim Öffnen bleibt die Bildschirmtastatur zu. Tab erreicht zuerst das X.
    if (firstPack) panelRef.current?.focus({ preventScroll: true });
  }, [firstPack]);

  const sceneKind = reason?.kind ?? 'pack';
  useEffect(() => {
    /* Der Anlass als Zaehler-Qualifier: login_view_pack / _card / _heart
       (lib/analytics.ts). */
    if (!preview) trackEvent('login_view', { surface: 'modal', context: sceneKind });
  }, [sceneKind, preview]);

  let title = t(firstPack ? 'firstPackTitle' : 'packTitle');
  let lead: string | undefined;
  if (reason?.kind === 'card') {
    title = t('cardTitle');
    lead = t('cardLead');
  } else if (reason?.kind === 'heart') {
    title = t('heartTitle');
    lead = t('heartLead');
  }

  const props = {
    art: <LoginSceneArt animated={firstPack} alt={lead ? '' : t('packAlt')} />,
    firstPack,
    title,
    lead,
    accountNote: firstPack ? undefined : t('accountNote'),
    intent,
    googleWarmup: reason?.kind === 'map-prompt' ? ('intent' as const) : ('mount' as const),
  };
  return (
    <div
      ref={panelRef}
      className={`homeV2 ${styles.frame}`}
      data-red-sheet=""
      data-first-pack={firstPack ? '' : undefined}
      data-login-panel=""
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onBack();
      }}
    >
      <WelcomeHeader iconOnly={firstPack} action={t('dismiss')} onClose={onBack} />
      <div className={styles.content}>
        {preview ? <LoginForm {...props} {...preview} /> : <LoginBoard {...props} />}
      </div>
    </div>
  );
}

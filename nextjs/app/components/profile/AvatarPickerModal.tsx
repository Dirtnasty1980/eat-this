'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import type { AvatarChoice } from '@/lib/firebase/useUserProfile';
import type { ProfileColor } from '@/lib/profile/profileColors';
import { useDialogFocus } from '@/lib/useDialogFocus';
import AvatarChoices from './AvatarChoices';
import styles from './AvatarPickerModal.module.css';

interface Props {
  current: AvatarChoice;
  color: ProfileColor;
  onApply: (c: AvatarChoice) => Promise<void> | void;
  onClose: () => void;
}

export default function AvatarPickerModal({ current, color, onApply, onClose }: Props) {
  const t = useTranslations('profile');
  const [selected, setSelected] = useState<AvatarChoice>(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useDialogFocus(true, panelRef, triggerRef);

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  async function apply() {
    if (saving) return;
    setSaving(true);
    setError(false);
    try {
      await onApply(selected);
      onClose();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={styles.layer}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`homeV2 ${styles.picker}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-picker-title"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header className={styles.header}>
          <h2 id="avatar-picker-title" ref={titleRef} tabIndex={-1}>
            {t('avatarModalTitle')}
          </h2>
          <button
            type="button"
            className={styles.close}
            aria-label={t('avatarModalClose')}
            onClick={onClose}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path
                d="M3 3l12 12M15 3L3 15"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>
        <AvatarChoices
          selected={selected}
          color={color}
          disabled={saving}
          onChange={(value) => {
            setSelected(value);
            setError(false);
          }}
        />
        {error && <p role="alert">{t('avatarError')}</p>}
        <button type="button" className="et-btn" disabled={saving} onClick={() => void apply()}>
          {t('avatarApply')}
        </button>
      </div>
    </div>,
    document.body
  );
}

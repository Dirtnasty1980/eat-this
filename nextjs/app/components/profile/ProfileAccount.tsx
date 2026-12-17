'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AvatarChoice } from '@/lib/firebase/useUserProfile';
import { avatarSrc } from '../avatarChoices';
import AccountSettings from './AccountSettings';
import styles from './Profile.module.css';

const AUTOSAVE_DELAY_MS = 900;

export default function ProfileAccount({
  name,
  email,
  memberSince,
  avatarIdx,
  onSaveName,
  onPickAvatar,
  onSignOut,
  invite,
}: {
  name: string;
  email: string | null;
  /** Anmeldezeitpunkt des Kontos (ISO) für die Zeile „Dabei seit“. */
  memberSince?: string | null;
  avatarIdx: AvatarChoice;
  onSaveName: (name: string) => Promise<void>;
  onPickAvatar: () => void;
  onSignOut: () => Promise<void>;
  /** „Zeig dein Deck“ samt Freunden steht am Desktop rechts neben dem Profil. */
  invite?: ReactNode;
}) {
  const t = useTranslations('profile');
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [savedName, setSavedName] = useState(name);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const savedRef = useRef(name);
  const inFlight = useRef(false);

  /* Der Name speichert sich selbst: kurz nach dem Tippen, beim Verlassen des
     Feldes und mit Enter. Das Feld bleibt dabei bedienbar — ein gesperrtes Feld
     risse beim Speichern den Cursor heraus. */
  const save = useCallback(
    async (raw: string) => {
      const next = raw.trim();
      if (!next || next === savedRef.current || inFlight.current) return;
      inFlight.current = true;
      setStatus('saving');
      try {
        await onSaveName(next);
        savedRef.current = next;
        setSavedName(next);
        setStatus('saved');
      } catch {
        setStatus('error');
      } finally {
        inFlight.current = false;
      }
    },
    [onSaveName]
  );

  useEffect(() => {
    const next = value.trim();
    /* Nach einem Fehler wartet es auf die nächste Eingabe oder das Verlassen des
       Feldes, statt im Takt zu wiederholen. */
    if (!next || next === savedName || status === 'error') return;
    const timer = window.setTimeout(() => void save(value), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [value, savedName, status, save]);

  function finishNameEdit() {
    if (value.trim()) void save(value);
    else setValue(savedName);
  }

  const sinceDate = memberSince ? new Date(memberSince) : null;
  const since =
    sinceDate && !Number.isNaN(sinceDate.getTime())
      ? sinceDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
      : null;

  const displayName = savedName || t('accountYou');
  const longestWord = Math.max(...displayName.split(/\s+/).map((word) => Array.from(word).length));
  const nameSize = Math.max(9, Math.min(16, 86 / longestWord));

  return (
    <div className={styles.account}>
      <div className={styles.accountMain}>
        <div className={styles.accountProfile}>
          <section
            className={styles.accountCard}
            data-red-sheet
            aria-labelledby="account-you"
          >
            <div className={styles.accountIntro}>
              <h2
                id="account-you"
                className={styles.accountName}
                style={{ fontSize: `clamp(28px, ${nameSize}cqw, 90px)` }}
              >
                {displayName}
              </h2>
              {since && <p className={styles.accountSince}>{t('accountSince', { date: since })}</p>}
              <button
                type="button"
                className="et-btn et-btn-alt et-btn-fit"
                aria-expanded={editing}
                aria-controls="profile-editor"
                onClick={() => {
                  if (editing) finishNameEdit();
                  setEditing(!editing);
                }}
              >
                {editing ? t('accountDone') : t('accountEdit')}
              </button>
            </div>
            <button
              type="button"
              className={styles.accountFigure}
              onClick={onPickAvatar}
              aria-label={t('changeAvatar')}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={avatarSrc(avatarIdx)} alt="" width={196} height={226} />
            </button>
          </section>
        </div>
        <div>
          <div id="profile-editor" className={styles.accountEditor} hidden={!editing}>
            <form
              className={styles.accountField}
              onSubmit={(event) => {
                event.preventDefault();
                void save(value);
              }}
            >
              <div className={styles.accountFieldHead}>
                <label htmlFor="profile-name" className={styles.accountLabel}>
                  {t('fieldName')}
                </label>
                <p className={styles.accountSave} role="status">
                  {status === 'saving' ? t('nameSaving') : status === 'saved' ? t('nameSaved') : ''}
                </p>
              </div>
              <input
                id="profile-name"
                name="name"
                autoComplete="given-name"
                required
                maxLength={40}
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setStatus('idle');
                }}
                onBlur={finishNameEdit}
              />
              <button type="button" className="et-btn et-btn-fit" onClick={onPickAvatar}>
                {t('changeAvatar')}
              </button>
            </form>
          </div>
          {status === 'error' && (
            <p className={styles.formError} role="alert">
              {t('nameError')}
            </p>
          )}
        </div>
      </div>
      {invite && <div className={styles.accountAside}>{invite}</div>}
      <AccountSettings email={email} onSignOut={onSignOut} />
    </div>
  );
}

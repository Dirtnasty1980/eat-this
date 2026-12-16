'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadDb } from '@/lib/firebase/loadDb';
import { profileColor, type ProfileColor } from '@/lib/profile/profileColors';

export type AvatarChoice = 1 | 2 | 3;

interface UserProfile {
  avatar: AvatarChoice | null;
  color: ProfileColor;
}

// localStorage cache key — per-uid so a sign-out / sign-in to a different
// account on the same device doesn't leak the previous avatar choice.
const CACHE_KEY = (uid: string) => `eatthis_avatar_${uid}`;
const colorKey = (uid: string) => `eatthis_profile_color_${uid}`;

function cachedProfile(uid: string | null): UserProfile {
  let color: ProfileColor = 'lilac';
  try {
    if (uid) color = profileColor(localStorage.getItem(colorKey(uid)));
  } catch {}
  return { avatar: readCachedAvatar(uid), color };
}

function cacheColor(uid: string, color: ProfileColor) {
  try {
    localStorage.setItem(colorKey(uid), color);
  } catch {}
}

function readCachedAvatar(uid: string | null): AvatarChoice | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY(uid));
    const n = Number(raw);
    return n === 1 || n === 2 || n === 3 ? (n as AvatarChoice) : null;
  } catch {
    return null;
  }
}

function writeCachedAvatar(uid: string, avatar: AvatarChoice) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_KEY(uid), String(avatar));
    const authHint = JSON.parse(window.localStorage.getItem('_authHint') || 'null') as {
      n?: string;
      a?: AvatarChoice;
    } | null;
    if (authHint?.n) {
      window.localStorage.setItem('_authHint', JSON.stringify({ ...authHint, a: avatar }));
    }
  } catch {}
}

// Subscribes to the user's profile doc. `avatar: null` means the user
// hasn't chosen one — UI falls back to a UID-derived default.
//
// Avatar is cached to localStorage so /profile renders the correct
// avatar on first paint, instead of flashing the UID-hash default while
// Firestore loads.
export function useUserProfile(uid: string | null) {
  const [profile, setProfile] = useState<UserProfile>(() => cachedProfile(uid));
  const [loading, setLoading] = useState<boolean>(!!uid);

  useEffect(() => {
    if (!uid) {
      setProfile(cachedProfile(null));
      setLoading(false);
      return;
    }
    // uid may have changed since mount — reseed avatar from the cache
    // for this uid before Firestore resolves.
    setProfile(cachedProfile(uid));
    setLoading(true);
    let unsub = () => {};
    let active = true;
    void (async () => {
      const [{ doc, onSnapshot }, db] = await Promise.all([import('firebase/firestore'), loadDb()]);
      if (!active) return;
      const ref = doc(db, 'users', uid);
      unsub = onSnapshot(
        ref,
        (snap) => {
          const data = snap.data();
          const rawAvatar = data?.avatar;
          const avatar: AvatarChoice | null =
            rawAvatar === 1 || rawAvatar === 2 || rawAvatar === 3 ? rawAvatar : null;
          const color = profileColor(data?.profileColor);
          if (!snap.metadata?.hasPendingWrites) {
            if (avatar !== null) writeCachedAvatar(uid, avatar);
            cacheColor(uid, color);
          }
          setProfile({ avatar, color });
          setLoading(false);
        },
        () => setLoading(false)
      );
    })();
    return () => {
      active = false;
      unsub();
    };
  }, [uid]);

  const setAvatar = useCallback(
    async (choice: AvatarChoice) => {
      if (!uid) return;
      const [{ doc, setDoc }, db] = await Promise.all([import('firebase/firestore'), loadDb()]);
      await setDoc(doc(db, 'users', uid), { avatar: choice }, { merge: true });
      // Erst nach erfolgreichem Speichern: ein Fehler darf keinen neuen
      // Charakter im lokalen Cache und im Profil zurücklassen.
      writeCachedAvatar(uid, choice);
      setProfile((current) => ({ ...current, avatar: choice }));
    },
    [uid]
  );

  const setColor = useCallback(
    async (color: ProfileColor) => {
      if (!uid) return;
      const [{ doc, setDoc }, db] = await Promise.all([import('firebase/firestore'), loadDb()]);
      // Firestore liefert lokale Änderungen und bei Ablehnung den letzten gültigen Stand.
      await setDoc(doc(db, 'users', uid), { profileColor: color }, { merge: true });
      cacheColor(uid, color);
    },
    [uid]
  );

  return { profile, loading, setAvatar, setColor };
}

// Deterministic fallback when the user hasn't picked an avatar yet.
export function defaultAvatarFromUid(uid: string): AvatarChoice {
  const slice = parseInt(uid.slice(0, 8), 16) || 0;
  return ((slice % 3) + 1) as AvatarChoice;
}

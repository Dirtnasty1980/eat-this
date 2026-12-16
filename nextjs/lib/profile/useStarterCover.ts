'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { User } from 'firebase/auth';
import { getDb } from '@/lib/firebase/config';
import { starterFace } from '@/lib/must-eat/cardImage';
import { starterCover, STARTER_PACK_DOC_ID } from '@/lib/starter-pack';

type Cover = { uid: string; faces: (string | null)[] };

// Das Profil kann beim Klick bereits unter dem Dialog liegen oder erst danach
// laden. Beide Wege übernehmen die Auswahl sofort, bevor Firestore sie bestätigt.
let pending: Cover | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function publish(cover: Cover | null) {
  pending = cover;
  for (const listener of listeners) listener();
}

function coverFor(uid: string, ids: string[], front: number): Cover {
  return { uid, faces: starterCover(ids, front).map((id) => (id ? starterFace(id) : null)) };
}

export function chooseStarterCover(
  user: Pick<User, 'uid' | 'getIdToken'>,
  ids: string[],
  index: number
) {
  if (!ids[index]) return;
  publish(coverFor(user.uid, ids, index));
  if (index === 0) return;
  // Das Cover darf die Navigation auch bei langsamer Verbindung nicht blockieren.
  void user
    .getIdToken()
    .then((token) =>
      fetch('/api/starter-pack', {
        method: 'PATCH',
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify({ coverFrontId: ids[index] }),
        keepalive: true,
      })
    )
    .then((response) => {
      if (!response.ok) throw new Error('Cover: ' + response.status);
    })
    .catch(() => {
      // Die Auswahl bleibt in diesem Tab erhalten. Die Ziehung ist bereits gespeichert.
    });
}

export function useStarterCover(uid: string | null) {
  const local = useSyncExternalStore(
    subscribe,
    () => pending,
    () => null
  );
  const [stored, setStored] = useState<Cover | null>(null);
  useEffect(() => {
    if (!uid) return;
    let active = true;
    let unsubscribe = () => {};
    void Promise.all([import('firebase/firestore'), getDb()])
      .then(([{ doc, onSnapshot }, db]) => {
        if (!active) return;
        unsubscribe = onSnapshot(
          doc(db, 'users', uid, 'entitlements', STARTER_PACK_DOC_ID),
          (snapshot) => {
            if (!active) return;
            const pack = snapshot.data();
            const ids: string[] =
              pack?.type === 'starter' && Array.isArray(pack.mustEatIds) ? pack.mustEatIds : [];
            const cover = coverFor(uid, ids, ids.indexOf(pack?.coverFrontId));
            setStored(cover);
            if (pending?.uid === uid && pending.faces.every((face, i) => face === cover.faces[i]))
              publish(null);
          },
          () => setStored(null)
        );
      })
      .catch(() => {
        if (active) setStored(null);
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid]);
  return local?.uid === uid ? local.faces : stored?.uid === uid ? stored.faces : undefined;
}

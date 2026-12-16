'use client';

import { useLoginModal } from '@/lib/auth';

export default function MustEatsStarterButton({ label, accent = false }: { label: string; accent?: boolean }) {
  const { open } = useLoginModal();
  return (
    <button type="button" className={accent ? 'et-btn et-btn-sm et-btn-accent' : 'et-btn'} onClick={() => open()}>
      {label}
    </button>
  );
}

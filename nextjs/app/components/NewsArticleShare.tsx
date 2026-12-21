'use client';

import { useShareLink } from '@/lib/useShareLink';
import ShareFallback from './ShareFallback';

interface Props {
  title: string;
  excerpt?: string;
  label: string;
  copiedLabel?: string;
}

export default function NewsArticleShare({ title, excerpt, label, copiedLabel }: Props) {
  const { copied, errorUrl, share } = useShareLink();
  const onShare = () => share({ title, text: excerpt || title, url: window.location.href });

  return (
    <>
      <button type="button" className="et-btn et-btn-text" onClick={onShare}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="5" cy="12" r="3" />
          <circle cx="18" cy="5" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m7.6 10.6 7.8-4.2M7.6 13.4l7.8 4.2" />
        </svg>
        <span>{copied ? copiedLabel || label : label}</span>
      </button>
      {errorUrl && <ShareFallback url={errorUrl} />}
    </>
  );
}

'use client';
import type { ReactElement } from 'react';
import { useShareLink } from '@/lib/useShareLink';
import ShareFallback from './ShareFallback';
import { trackEvent } from '@/lib/analytics';

interface Props {
  /** Shared title/text of the native sheet. */
  title: string;
  /** Analytics item id — the restaurant slug. */
  slug: string;
  contentType: string;
  className?: string;
  icon?: ReactElement;
  label: string;
  copiedLabel: string;
  /** Share this URL instead of the current page — the profile's invite link
   *  is not the address the user is standing on. */
  url?: string;
}

export default function ShareButton({
  title,
  slug,
  contentType,
  className,
  icon,
  label,
  copiedLabel,
  url: shareUrl,
}: Props) {
  const { copied, errorUrl, share } = useShareLink();

  return (
    <>
    {icon && <span role="status">{copied && copiedLabel}</span>}
    <button
      aria-label={icon ? label : undefined}
      title={icon ? label : undefined}
      type="button"
      className={className}
      onClick={async () => {
        const url = shareUrl ? new URL(shareUrl, window.location.origin).href : window.location.href;
        const shareData = { title, text: title, url };
        const method = await share(shareData);
        if (method) trackEvent('share', { content_type: contentType, item_id: slug, method });
      }}
    >
      {icon ?? (copied ? copiedLabel : label)}
    </button>
    {errorUrl && <ShareFallback url={errorUrl} />}
    </>
  );
}

import { Link } from '@/i18n/navigation';
import { CloseIcon } from './map/icons';
import { BRAND_WORDMARK } from '@/lib/constants';
import styles from './Welcome.module.css';

export default function WelcomeHeader({
  iconOnly = false,
  action,
  href,
  disabled,
  onClose,
}: {
  iconOnly?: boolean;
  action: string;
  href?: string;
  disabled?: boolean;
  onClose: () => void;
}) {
  return (
    <header className={styles.header}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...BRAND_WORDMARK} alt="eat this." />
      {iconOnly ? (
        <button className={styles.dismiss} aria-label={action} type="button" onClick={onClose}>
          <CloseIcon />
        </button>
      ) : href ? (
        <Link className="et-btn et-btn-text et-btn-sm" href={href} onClick={onClose}>
          {action}
        </Link>
      ) : (
        <button
          className="et-btn et-btn-text et-btn-sm"
          type="button"
          disabled={disabled}
          onClick={onClose}
        >
          {action}
        </button>
      )}
    </header>
  );
}

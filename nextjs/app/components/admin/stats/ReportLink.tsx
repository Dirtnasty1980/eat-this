import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import type { ReportKey } from '../StatsDashboard';

export default function ReportLink({
  report,
  onOpen,
  className,
  current,
  children,
}: {
  report: ReportKey;
  onOpen: (report: ReportKey) => void;
  className: string;
  current?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={`/admin/stats#${report}`}
      className={className}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
          return;
        event.preventDefault();
        onOpen(report);
      }}
    >
      {children}
    </Link>
  );
}

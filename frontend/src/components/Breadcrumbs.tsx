'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

export interface BreadcrumbItem {
  label: string;
  /** Where the item leads. The last item is the current page and is never a link. */
  href?: string;
}

/** GEN-15: where you are and the way back up, e.g. Home / Flights / Booking. */
export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  const t = useTranslations('common');
  const p = usePhrase();
  return (
    <nav aria-label={t('breadcrumb')} className="breadcrumbs">
      <ol className="breadcrumbs-list">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="breadcrumbs-item">
              {isLast || !item.href ? (
                <span aria-current={isLast ? 'page' : undefined}>{p(item.label)}</span>
              ) : (
                <Link href={item.href}>{p(item.label)}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

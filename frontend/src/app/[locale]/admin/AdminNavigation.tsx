'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './admin.module.css';

const destinations = [
  { label: 'Dashboard', href: '/admin' },
  { label: 'Accounts', href: '/admin/accounts' },
  { label: 'Create moderator', href: '/admin/moderators/new' },
  { label: 'Providers', href: '/admin/providers' },
  { label: 'Bookings', href: '/admin/bookings' },
  { label: 'Reports', href: '/admin/reports' },
  { label: 'Audit logs', href: '/admin/audit-logs' },
  { label: 'Analytics', href: '/admin/analytics' },
];

export function AdminNavigation() {
  const t = useTranslations('adminNavigation');
  const p = usePhrase();
  const path = usePathname();
  return (
    <nav aria-label={t('adminNavigation')} className={styles.navigation}>
      <ul>
        {destinations.map(({ label, href }) => {
          const active = path === href || (href !== '/admin' && path.startsWith(href + '/'));
          return (
            <li key={href}>
              <Link className={styles.destination} href={href} aria-current={active ? 'page' : undefined}>{p(label)}</Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
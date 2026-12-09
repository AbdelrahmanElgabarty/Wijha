'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApi } from '@/api/useApi';

/** SWR key of the unread count; the list revalidates it after marking a notification read. */
export const UNREAD_COUNT_KEY = '/api/notifications/unread-count';

/**
 * GEN-01: the header link to /notifications with the number of unread notifications. Rendered by the
 * Header only for a signed-in user (any role). Rechecks every minute and whenever the window regains focus.
 */
export function NotificationBell() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { data } = useApi<{ unreadCount: number }>(UNREAD_COUNT_KEY, { refreshInterval: 60_000 });
  const unread = data?.unreadCount ?? 0;
  const current = pathname === '/notifications';
  return (
    <Link
      className="site-nav-link notification-bell"
      href="/notifications"
      aria-current={current ? 'page' : undefined}
      aria-label={unread > 0 ? t('notificationsUnread', { count: unread }) : t('notifications')}
    >
      <svg className="notification-bell-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 3a6 6 0 0 0-6 6v3.6L4.3 16a1 1 0 0 0 .9 1.5h13.6a1 1 0 0 0 .9-1.5L18 12.6V9a6 6 0 0 0-6-6Zm-2.5 16a2.5 2.5 0 0 0 5 0Z" />
      </svg>
      <span className="visually-hidden">{t('notifications')}</span>
      {unread > 0 ? (
        <span className="notification-badge" aria-hidden="true">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}

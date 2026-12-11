import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/PageHeader';
import { RequireAuth } from '@/components/RequireAuth';
import { NotificationList } from '@/features/notifications/NotificationList';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'notifications');
}

/** GEN-01: /notifications, for every role. */
export default function NotificationsPage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('notificationsPage');
  return (
    <RequireAuth>
      <PageHeader title={t('notifications')} description={t('bookingsRefundsScheduleChangesAndAccount')} />
      <NotificationList />
    </RequireAuth>
  );
}

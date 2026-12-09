import type { Metadata } from 'next';
import { PageHeader } from '@/components/PageHeader';
import { RequireAuth } from '@/components/RequireAuth';
import { NotificationList } from '@/features/notifications/NotificationList';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Notifications | ${SITE_NAME}` };

/** GEN-01: /notifications, for every role. */
export default function NotificationsPage() {
  return (
    <RequireAuth>
      <PageHeader title="Notifications" description="Bookings, refunds, schedule changes and account updates." />
      <NotificationList />
    </RequireAuth>
  );
}

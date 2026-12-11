import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { AnalyticsClient } from './AnalyticsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'analyticsAdmin');
}

/** BON-01: /admin/analytics, admins only (the admin layout checks too). */
export default function AnalyticsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <AnalyticsClient />
    </RequireRole>
  );
}

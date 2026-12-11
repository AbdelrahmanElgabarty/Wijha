import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { PoliciesPage } from '@/features/airline/components/PoliciesPage';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'airlinePolicies');
}

export default function AirlinePoliciesPage() {
  return (
    <RequireRole roles={['AIRLINE_MODERATOR']}>
      <PoliciesPage />
    </RequireRole>
  );
}

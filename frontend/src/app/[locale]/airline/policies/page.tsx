import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { PoliciesPage } from '@/features/airline/components/PoliciesPage';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Airline policies | ${SITE_NAME}` };

export default function AirlinePoliciesPage() {
  return (
    <RequireRole roles={['AIRLINE_MODERATOR']}>
      <PoliciesPage />
    </RequireRole>
  );
}

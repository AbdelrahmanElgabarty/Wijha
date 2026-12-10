import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { CreateFlightForm } from '@/features/airline/components/CreateFlightForm';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `New flight | ${SITE_NAME}` };

export default function NewFlightPage() {
  return (
    <RequireRole roles={['AIRLINE_MODERATOR']}>
      <CreateFlightForm />
    </RequireRole>
  );
}

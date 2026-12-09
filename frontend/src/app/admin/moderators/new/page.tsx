import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { CreateModeratorClient } from './CreateModeratorClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Create moderator | Admin | ${SITE_NAME}` };

export default function CreateModeratorPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <CreateModeratorClient />
    </RequireRole>
  );
}

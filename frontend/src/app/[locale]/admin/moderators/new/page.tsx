import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { CreateModeratorClient } from './CreateModeratorClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'createModeratorAdmin');
}

export default function CreateModeratorPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <CreateModeratorClient />
    </RequireRole>
  );
}

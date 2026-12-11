import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { AccountsClient } from './AccountsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'accountsAdmin');
}

export default function AccountsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <AccountsClient />
    </RequireRole>
  );
}

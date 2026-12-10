import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { AccountsClient } from './AccountsClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Accounts | Admin | ${SITE_NAME}` };

export default function AccountsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <AccountsClient />
    </RequireRole>
  );
}

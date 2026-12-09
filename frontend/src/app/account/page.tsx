import type { Metadata } from 'next';
import { RequireAuth } from '@/components/RequireAuth';
import { AccountSections } from '@/features/account/AccountSections';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Account | ${SITE_NAME}` };

/** ACC-08 / ACC-09: /account, the signed-in user's profile and password. */
export default function AccountPage() {
  return (
    <RequireAuth>
      <AccountSections />
    </RequireAuth>
  );
}

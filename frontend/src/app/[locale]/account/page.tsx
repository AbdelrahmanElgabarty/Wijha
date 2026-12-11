import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireAuth } from '@/components/RequireAuth';
import { AccountSections } from '@/features/account/AccountSections';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'account');
}

/** ACC-08 / ACC-09: /account, the signed-in user's profile and password. */
export default function AccountPage() {
  return (
    <RequireAuth>
      <AccountSections />
    </RequireAuth>
  );
}

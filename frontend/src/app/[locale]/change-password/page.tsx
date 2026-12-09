import type { Metadata } from 'next';
import { pageTitle } from '@/i18n/metadata';
import { ChangePasswordForm } from '@/components/ChangePasswordForm';
import { RequireAuth } from '@/components/RequireAuth';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: await pageTitle(params, 'changePassword') };
}

export default function ChangePasswordPage() {
  // allowMustChange: this is the one page a user with a temporary password may use.
  // A guest goes to plain /login: there is nothing to come back to once the session is gone.
  return (
    <RequireAuth allowMustChange resumeAfterLogin={false}>
      <ChangePasswordForm />
    </RequireAuth>
  );
}

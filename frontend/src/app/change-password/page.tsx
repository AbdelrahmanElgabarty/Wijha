import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ChangePasswordForm } from '@/components/ChangePasswordForm';
import { RequireAuth } from '@/components/RequireAuth';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: t('pageTitle', { page: (await getTranslations('changePassword'))('metaTitle') }) };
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

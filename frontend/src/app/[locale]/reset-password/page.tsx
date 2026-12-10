import type { Metadata } from 'next';
import { pageTitle } from '@/i18n/metadata';
import { ResetPasswordForm } from '@/features/account/ResetPasswordForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: await pageTitle(params, 'resetPassword'), robots: { index: false } };
}

/** ACC-07: opened from the password reset email, /reset-password?token=... */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetPasswordForm token={typeof token === 'string' ? token : ''} />;
}

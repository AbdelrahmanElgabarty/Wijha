import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/features/account/ResetPasswordForm';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = {
  title: `Reset password | ${SITE_NAME}`,
  robots: { index: false },
};

/** ACC-07: opened from the password reset email, /reset-password?token=... */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetPasswordForm token={typeof token === 'string' ? token : ''} />;
}

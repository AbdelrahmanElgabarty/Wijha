import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/features/account/ResetPasswordForm';

export const metadata: Metadata = {
  title: 'Reset password | Travel Planning and Booking Platform',
  robots: { index: false },
};

/** ACC-07: opened from the password reset email, /reset-password?token=... */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <ResetPasswordForm token={typeof token === 'string' ? token : ''} />;
}

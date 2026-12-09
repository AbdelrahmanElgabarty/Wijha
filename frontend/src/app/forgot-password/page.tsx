import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/features/account/ForgotPasswordForm';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Forgot password | ${SITE_NAME}` };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}

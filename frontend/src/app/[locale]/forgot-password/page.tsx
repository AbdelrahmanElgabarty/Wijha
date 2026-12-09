import type { Metadata } from 'next';
import { pageTitle } from '@/i18n/metadata';
import { ForgotPasswordForm } from '@/features/account/ForgotPasswordForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: await pageTitle(params, 'forgotPassword') };
}

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}

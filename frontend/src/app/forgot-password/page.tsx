import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ForgotPasswordForm } from '@/features/account/ForgotPasswordForm';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: t('pageTitle', { page: (await getTranslations('forgotPassword'))('metaTitle') }) };
}

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}

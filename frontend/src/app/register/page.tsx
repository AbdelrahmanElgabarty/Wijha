import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RegisterForm } from '@/features/account/RegisterForm';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: t('pageTitle', { page: (await getTranslations('register'))('metaTitle') }) };
}

export default function RegisterPage() {
  return <RegisterForm />;
}

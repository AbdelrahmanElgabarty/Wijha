import type { Metadata } from 'next';
import { pageTitle } from '@/i18n/metadata';
import { RegisterForm } from '@/features/account/RegisterForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: await pageTitle(params, 'register') };
}

export default function RegisterPage() {
  return <RegisterForm />;
}

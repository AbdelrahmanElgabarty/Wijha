import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { LoginForm } from '@/components/LoginForm';
import { Spinner } from '@/components/Spinner';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: t('pageTitle', { page: (await getTranslations('login'))('metaTitle') }) };
}

export default function LoginPage() {
  // useSearchParams (for returnTo) needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={<Spinner />}>
      <LoginForm />
    </Suspense>
  );
}

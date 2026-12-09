import type { Metadata } from 'next';
import { pageTitle } from '@/i18n/metadata';
import { Suspense } from 'react';
import { LoginForm } from '@/components/LoginForm';
import { Spinner } from '@/components/Spinner';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: await pageTitle(params, 'login') };
}

export default function LoginPage() {
  // useSearchParams (for returnTo) needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={<Spinner />}>
      <LoginForm />
    </Suspense>
  );
}

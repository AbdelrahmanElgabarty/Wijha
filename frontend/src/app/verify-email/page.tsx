import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/PageHeader';
import { VerifyEmail } from '@/features/account/VerifyEmail';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: t('pageTitle', { page: (await getTranslations('verifyEmail'))('metaTitle') }), robots: { index: false } };
}

/** ACC-02: opened from the verification email, /verify-email?token=... */
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const t = await getTranslations('verifyEmail');
  return (
    <>
      <PageHeader title={t('title')} />
      <VerifyEmail token={typeof token === 'string' ? token : ''} />
    </>
  );
}

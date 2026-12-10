import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { pageTitle } from '@/i18n/metadata';
import { toLocale } from '@/i18n/locales';
import { PageHeader } from '@/components/PageHeader';
import { VerifyEmail } from '@/features/account/VerifyEmail';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: await pageTitle(params, 'verifyEmail'), robots: { index: false } };
}

/** ACC-02: opened from the verification email, /verify-email?token=... */
export default async function VerifyEmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const t = await getTranslations({ locale: toLocale((await params).locale), namespace: 'verifyEmail' });
  return (
    <>
      <PageHeader title={t('title')} />
      <VerifyEmail token={typeof token === 'string' ? token : ''} />
    </>
  );
}

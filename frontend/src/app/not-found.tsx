import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('notFound');
  const tc = await getTranslations('common');
  return { title: tc('pageTitle', { page: t('metaTitle') }) };
}

/** #224: any address with no page, and any `notFound()` call, shows this inside the normal layout. */
export default function NotFound() {
  const t = useTranslations('notFound');
  const tc = useTranslations('common');
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <EmptyState
        icon="🧭"
        title={t('emptyTitle')}
        description={t('emptyText')}
        action={{ label: tc('backToHome'), href: '/' }}
      />
    </>
  );
}

'use client';

import { useTranslations } from 'next-intl';
import { EmptyState } from './EmptyState';
import { PageHeader } from './PageHeader';

/** #224: the text of the "Page not found" page, in the visitor's language. */
export function NotFoundContent() {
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

'use client';

import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

/** BLG-12: an unknown id or a deactivated account. Both look the same on purpose. */
export function AuthorNotFound() {
  const t = useTranslations('authorsNotFoundDetail');
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('blog'), href: '/blog' }, { label: t('authorNotFound') }]} />
      <PageHeader title={t('authorNotFound')} description={t('thisAuthorDoesNotExistOr')} />
      <EmptyState title={t('nothingToShowHere')} description={t('readTheTravelStoriesInstead')} action={{ label: t('showAllPosts'), href: '/blog' }} />
    </>
  );
}

'use client';

import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

/** BLG-02: an unknown post, a draft, or a post hidden by a moderator. Next.js answers with status 404. */
export function PostNotFound() {
  const t = useTranslations('blogNotFoundDetail');
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('blog'), href: '/blog' }, { label: t('postNotFound') }]} />
      <PageHeader title={t('postNotFound')} description={t('thisPostDoesNotExistIs')} />
      <EmptyState icon="📝" title={t('nothingToReadHere')} description={t('browseTheOtherTravelStoriesInstead')}
        action={{ label: t('showAllPosts'), href: '/blog' }} />
    </>
  );
}

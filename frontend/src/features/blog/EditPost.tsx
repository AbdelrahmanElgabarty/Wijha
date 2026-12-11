'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { myPostKey, type Post } from '@/api/blog';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { isNotFoundError } from '@/lib/api';
import { PostEditor } from './PostEditor';

const crumbs = [
  { label: 'Home', href: '/' },
  { label: 'Blog', href: '/blog' },
  { label: 'My posts', href: '/blog/mine' },
  { label: 'Edit post' },
];

/** BLG-04: load one of my own posts (drafts included) and open it in the editor. Someone else's post is "not found". */
export function EditPost({ id }: { id: string }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('editPost');
  const { data, error, isLoading, mutate } = useApi<Post>(myPostKey(id));

  let content;
  if (isNotFoundError(error)) {
    content = <EmptyState title={t('postNotFound')} description={t('itMayHaveBeenDeletedOr')}
      action={{ label: t('goToMyPosts'), href: '/blog/mine' }} />;
  } else if (error) {
    const friendly = toFriendlyError(error);
    content = <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>{friendly.message}</Alert>;
  } else if (isLoading || !data) {
    content = <><Spinner label={t('loadingPost')} /><Skeleton lines={6} /></>;
  } else {
    content = <PostEditor key={data.id} post={data} />;
  }

  return (
    <>
      <Breadcrumbs items={crumbs} />
      <PageHeader title={t('editPost')} description={t('changeTheTextTagsAndImages')} />
      {content}
    </>
  );
}

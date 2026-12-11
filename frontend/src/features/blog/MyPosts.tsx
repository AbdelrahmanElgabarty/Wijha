'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { editPostHref, MY_POSTS_PATH, postHref, type MyPostRow } from '@/api/blog';
import { usePaginated } from '@/api/usePaginated';
import { useAuth } from '@/components/AuthProvider';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { Pagination } from '@/components/Pagination';
import { StatusBadge } from '@/components/StatusBadge';
import { formatInZone } from '@/lib/formatInZone';
import { useDeletePost } from './delete/useDeletePost';

const date = (iso?: string) => formatInZone(iso, 'UTC', { dateOnly: true });

/** BLG-03: my own posts, drafts and hidden posts included, newest first, 10 per page. BLG-04: delete one. */
export function MyPosts() {
  const t = useTranslations('myPosts');
  const { user } = useAuth();
  const list = usePaginated<MyPostRow>(MY_POSTS_PATH);
  // After a delete the list is read again; a page left empty falls back to the one before it (usePaginated).
  const { remove, deleting, alert } = useDeletePost(async () => { await list.revalidate(); });

  const columns: TableColumn<MyPostRow>[] = [
    { id: 'title', header: t('title'), cell: (post) => <Link href={editPostHref(post.id)}>{post.title}</Link> },
    {
      id: 'status', header: t('status'), cell: (post) => (
        <>
          <StatusBadge status={post.status} />
          {post.isHidden ? <> <StatusBadge status="HIDDEN_BY_MODERATOR" /></> : null}
        </>
      ),
    },
    // Published posts show when they went live; drafts show when they were started.
    { id: 'date', header: t('date'), cell: (post) => (post.status === 'PUBLISHED' ? t('publishedDate', { date: date(post.publishedAt) }) : t('createdDate', { date: date(post.createdAt) })) },
    { id: 'likes', header: t('likes'), cell: (post) => post.likeCount },
    { id: 'comments', header: t('comments'), cell: (post) => post.commentCount },
    {
      id: 'actions', header: t('actions'), cell: (post) => (
        <>
          <Link href={editPostHref(post.id)}>{t('edit')}</Link>
          {post.status === 'PUBLISHED' && !post.isHidden ? <> · <Link href={postHref(post.id)}>{t('view')}</Link></> : null}
          {' · '}
          <button type="button" className="btn btn-sm btn-quiet-danger" disabled={deleting !== null}
            aria-busy={deleting === post.id || undefined} aria-label={t('deleteTitle', { title: post.title })}
            onClick={() => void remove({ id: post.id, title: post.title, authorId: user?.id ?? '' })}>
            {t('delete')}
          </button>
        </>
      ),
    },
  ];

  if (list.data && list.data.total === 0 && !list.error) {
    return <EmptyState icon="📝" title={t('youHaventWrittenAnyPostsYet')} description={t('shareATripSaveItAs')}
      action={{ label: t('writeAPost'), href: '/blog/new' }} />;
  }
  return (
    <>
      {alert}
      <DataTable caption={t('myPosts')} columns={columns} rows={list.items} rowKey={(post) => post.id}
        isLoading={list.isLoading} error={list.error} onRetry={() => void list.revalidate()} emptyTitle={t('noPostsOnThisPage')} />
      {list.data && !list.error ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}
    </>
  );
}

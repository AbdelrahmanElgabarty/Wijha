'use client';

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
  const { user } = useAuth();
  const list = usePaginated<MyPostRow>(MY_POSTS_PATH);
  // After a delete the list is read again; a page left empty falls back to the one before it (usePaginated).
  const { remove, deleting, alert } = useDeletePost(async () => { await list.revalidate(); });

  const columns: TableColumn<MyPostRow>[] = [
    { id: 'title', header: 'Title', cell: (post) => <Link href={editPostHref(post.id)}>{post.title}</Link> },
    {
      id: 'status', header: 'Status', cell: (post) => (
        <>
          <StatusBadge status={post.status} />
          {post.isHidden ? <> <StatusBadge status="HIDDEN_BY_MODERATOR" /></> : null}
        </>
      ),
    },
    // Published posts show when they went live; drafts show when they were started.
    { id: 'date', header: 'Date', cell: (post) => (post.status === 'PUBLISHED' ? `Published ${date(post.publishedAt)}` : `Created ${date(post.createdAt)}`) },
    { id: 'likes', header: 'Likes', cell: (post) => post.likeCount },
    { id: 'comments', header: 'Comments', cell: (post) => post.commentCount },
    {
      id: 'actions', header: 'Actions', cell: (post) => (
        <>
          <Link href={editPostHref(post.id)}>Edit</Link>
          {post.status === 'PUBLISHED' && !post.isHidden ? <> · <Link href={postHref(post.id)}>View</Link></> : null}
          {' · '}
          <button type="button" className="btn btn-sm btn-quiet-danger" disabled={deleting !== null}
            aria-busy={deleting === post.id || undefined} aria-label={`Delete "${post.title}"`}
            onClick={() => void remove({ id: post.id, title: post.title, authorId: user?.id ?? '' })}>
            Delete
          </button>
        </>
      ),
    },
  ];

  if (list.data && list.data.total === 0 && !list.error) {
    return <EmptyState icon="📝" title="You haven't written any posts yet" description="Share a trip: save it as a draft or publish it right away."
      action={{ label: 'Write a post', href: '/blog/new' }} />;
  }
  return (
    <>
      {alert}
      <DataTable caption="My posts" columns={columns} rows={list.items} rowKey={(post) => post.id}
        isLoading={list.isLoading} error={list.error} onRetry={() => void list.revalidate()} emptyTitle="No posts on this page" />
      {list.data && !list.error ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}
    </>
  );
}

'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { PostDetail } from '@/api/blog';
import { useDeletePost } from './useDeletePost';

/** BLG-04 on the post page: shown to the author only (PostEngagement decides); goes to My posts afterwards. */
export function DeleteOwnPost({ post }: { post: PostDetail }) {
  const t = useTranslations('deleteOwnPost');
  const router = useRouter();
  const { remove, deleting, alert } = useDeletePost(() => router.push('/blog/mine'));
  return (
    <>
      <button type="button" className="btn btn-sm btn-quiet-danger" disabled={deleting !== null} aria-busy={deleting !== null || undefined}
        onClick={() => void remove({ id: post.id, title: post.title, authorId: post.author.id })}>
        {t('deletePost')}
      </button>
      {alert}
    </>
  );
}

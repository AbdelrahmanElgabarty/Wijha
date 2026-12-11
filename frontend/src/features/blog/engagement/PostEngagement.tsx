'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { editPostHref, type PostDetail } from '@/api/blog';
import { AdminDeleteButton } from '@/components/AdminDeleteButton';
import { AdminHideButton } from '@/components/AdminHideButton';
import { useAuth } from '@/components/AuthProvider';
import { DeleteOwnPost } from '../delete/DeleteOwnPost';
import { refreshPostPages } from '../delete/refreshPostPages';
import { LikeButton } from './LikeButton';
import { PostComments } from './PostComments';
import { ReportButton } from './ReportButton';
import styles from '../blog.module.css';

/**
 * BLG-05, BLG-06, BLG-07 and GEN-09 on the post page. The page itself is cached for everyone (ISR); everything that
 * depends on who is reading (their like, their comments, the forms) lives in these client components.
 */
export function PostEngagement({ post }: { post: PostDetail }) {
  const t = useTranslations('postEngagement');
  const { user } = useAuth();
  const router = useRouter();
  const isAuthor = user?.id === post.author.id;
  async function leave() {
    await refreshPostPages(post.id, post.author.id);
    router.push('/blog');
  }
  return (
    <>
      <div className={styles.engagement}>
        <LikeButton postId={post.id} initialCount={post.likeCount} />
        {/* BLG-04: only the author sees Edit (row 32) and Delete; the backend also refuses anyone else (404). */}
        {isAuthor ? (
          <>
            <Link className="btn btn-sm" href={editPostHref(post.id)}>{t('editPost')}</Link>
            <DeleteOwnPost post={post} />
          </>
        ) : user?.role === 'ADMIN' ? (
          // GEN-10 (row 30): an admin hides or deletes directly instead of filing a report. Either way the post
          // leaves the cached public pages, so both refresh them and go back to the blog.
          <>
            <AdminHideButton type="POST" id={post.id} name={post.title} small onHidden={leave} />
            <AdminDeleteButton type="POST" id={post.id} name={post.title} small onDeleted={leave} />
          </>
        ) : (
          <ReportButton targetType="POST" targetId={post.id} label={t('reportPost')} />
        )}
      </div>
      <PostComments post={post} />
    </>
  );
}

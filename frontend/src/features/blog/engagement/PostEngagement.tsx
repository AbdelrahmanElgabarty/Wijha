'use client';

import Link from 'next/link';
import { editPostHref, type PostDetail } from '@/api/blog';
import { useAuth } from '@/components/AuthProvider';
import { DeleteOwnPost } from '../delete/DeleteOwnPost';
import { LikeButton } from './LikeButton';
import { PostComments } from './PostComments';
import { ReportButton } from './ReportButton';
import styles from '../blog.module.css';

/**
 * BLG-05, BLG-06, BLG-07 and GEN-09 on the post page. The page itself is cached for everyone (ISR); everything that
 * depends on who is reading (their like, their comments, the forms) lives in these client components.
 */
export function PostEngagement({ post }: { post: PostDetail }) {
  const { user } = useAuth();
  const isAuthor = user?.id === post.author.id;
  return (
    <>
      <div className={styles.engagement}>
        <LikeButton postId={post.id} initialCount={post.likeCount} />
        {/* BLG-04: only the author sees Edit (row 32) and Delete; the backend also refuses anyone else (404). */}
        {isAuthor ? (
          <>
            <Link className="btn btn-sm" href={editPostHref(post.id)}>Edit post</Link>
            <DeleteOwnPost post={post} />
          </>
        ) : (
          <ReportButton targetType="POST" targetId={post.id} label="Report post" />
        )}
      </div>
      <PostComments post={post} />
    </>
  );
}

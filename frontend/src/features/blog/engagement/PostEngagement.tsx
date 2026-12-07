'use client';

import type { PostDetail } from '@/api/blog';
import { useAuth } from '@/components/AuthProvider';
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
        {isAuthor ? null : <ReportButton targetType="POST" targetId={post.id} label="Report post" />}
      </div>
      <PostComments post={post} />
    </>
  );
}

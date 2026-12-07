'use client';

import { useState } from 'react';
import { likePost, postLikeKey, unlikePost, type PostLike } from '@/api/blog';
import { useApi } from '@/api/useApi';
import { useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import { toFriendlyError } from '@/lib/apiError';
import { useSignInRedirect } from './useSignInRedirect';
import styles from '../blog.module.css';

const plural = (count: number) => `${count} ${count === 1 ? 'like' : 'likes'}`;

/**
 * BLG-06: like a post once, or take the like back. The cached post page cannot know who is reading, so a signed-in
 * reader's own like state is loaded here; a guest sees the count and is sent to log in on click.
 */
export function LikeButton({ postId, initialCount }: { postId: string; initialCount: number }) {
  const { user } = useAuth();
  const toast = useToast();
  const signIn = useSignInRedirect();
  const status = useApi<PostLike>(user ? postLikeKey(postId) : null);
  const [busy, setBusy] = useState(false);

  const liked = status.data?.liked ?? false;
  const count = status.data?.likeCount ?? initialCount;

  async function toggle() {
    if (!user) {
      signIn();
      return;
    }
    setBusy(true);
    try {
      // The answer carries the new state and the real count, so two tabs or two clicks never drift.
      const next = await (liked ? unlikePost(postId) : likePost(postId));
      await status.mutate(next, { revalidate: false });
    } catch (error) {
      toast.error(toFriendlyError(error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={`btn ${liked ? styles.liked : ''}`} aria-pressed={user ? liked : undefined}
      disabled={busy || (Boolean(user) && status.isLoading)} onClick={() => void toggle()}>
      <span aria-hidden="true">{liked ? '♥' : '♡'}</span> {liked ? 'Liked' : 'Like'} · {plural(count)}
    </button>
  );
}

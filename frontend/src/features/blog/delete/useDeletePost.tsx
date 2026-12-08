'use client';

import { useState, type ReactNode } from 'react';
import { deletePost } from '@/api/blog';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';
import { toFriendlyError, type FriendlyError } from '@/lib/apiError';
import { refreshPostPages } from './refreshPostPages';

export interface DeletablePost {
  id: string;
  title: string;
  authorId: string;
}

/**
 * BLG-04: delete one of my posts. Asks first (shared destructive confirm), then deletes, refreshes the
 * cached post and author pages and shows a toast. A failure is shown in `alert` with a Retry button,
 * which tries the same post again without asking a second time.
 */
export function useDeletePost(onDeleted: (post: DeletablePost) => void | Promise<void>) {
  const confirm = useConfirm();
  const toast = useToast();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ post: DeletablePost; error: FriendlyError } | null>(null);

  async function run(post: DeletablePost) {
    setFailed(null);
    setDeleting(post.id);
    try {
      await deletePost(post.id);
    } catch (error) {
      setFailed({ post, error: toFriendlyError(error) });
      setDeleting(null);
      return;
    }
    // The post is gone either way; a failed cache refresh only means the old page lingers up to 60 seconds.
    await refreshPostPages(post.id, post.authorId).catch(() => undefined);
    toast.success('Post deleted.');
    setDeleting(null);
    await onDeleted(post);
  }

  async function remove(post: DeletablePost) {
    const ok = await confirm({
      title: 'Delete this post?',
      message: `"${post.title}" is deleted for good, with its comments, likes and images. This cannot be undone.`,
      confirmLabel: 'Delete post',
      destructive: true,
    });
    if (ok) await run(post);
  }

  const alert: ReactNode = failed ? (
    <Alert variant="error" title={`Could not delete "${failed.post.title}"`} hint={failed.error.hint}
      onRetry={() => void run(failed.post)}>
      {failed.error.message}
    </Alert>
  ) : null;

  return { remove, deleting, alert };
}

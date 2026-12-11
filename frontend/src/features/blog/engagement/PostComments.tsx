'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePhrase } from '@/i18n/phrases';
import { useState } from 'react';
import {
  addComment, COMMENTS_PER_PAGE, deleteComment, editComment, postCommentsPageKey, postHref,
  type PostComment, type PostDetail,
} from '@/api/blog';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { useConfirm } from '@/components/ConfirmProvider';
import { Pagination } from '@/components/Pagination';
import { useToast } from '@/components/ToastProvider';
import { emptyMessages } from '@/components/emptyMessages';
import { formatInZone } from '@/lib/formatInZone';
import { loginUrl } from '@/lib/returnTo';
import { CommentBox } from './CommentBox';
import { AdminDeleteButton } from '@/components/AdminDeleteButton';
import { AdminHideButton } from '@/components/AdminHideButton';
import { ReportButton } from './ReportButton';
import styles from '../blog.module.css';

/** The name the backend gives the author of a comment whose account was deactivated (ACC-12). */
const DELETED_USER = 'Deleted user';

const day = (iso: string) => formatInZone(iso, 'UTC', { dateOnly: true });
const lastPageFor = (count: number) => Math.max(1, Math.ceil(count / COMMENTS_PER_PAGE));

/**
 * BLG-05 / BLG-07: the comments of a published post, oldest first, ten per page. Signed-in readers add comments and
 * edit or delete their own; anyone else's comment can be reported (GEN-09). Guests read, and are sent to log in to act.
 * The first page arrives with the cached post page and is refreshed in the browser, so a new comment is never missed.
 */
export function PostComments({ post }: { post: PostDetail }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('adminHide');
  const tc = useTranslations('postComments');
  const p = usePhrase();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [page, setPage] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const comments = useApi<PostDetail>(postCommentsPageKey(post.id, page), page === 1 ? { fallbackData: post } : undefined);

  const data = comments.data;
  const total = data?.commentCount ?? post.commentCount;
  const totalPages = total === 0 ? 0 : lastPageFor(total);

  async function add(body: string) {
    await addComment(post.id, body);
    toast.success(tc('commentPosted'));
    // Oldest first: the new comment is on the last page.
    const last = lastPageFor(total + 1);
    if (last === page) await comments.mutate();
    else setPage(last);
  }

  async function save(comment: PostComment, body: string) {
    await editComment(comment.id, body);
    setEditingId(null);
    await comments.mutate();
    toast.success(tc('commentUpdated'));
  }

  /** After a comment is gone, a page that is now empty falls back to the one before it. */
  async function afterRemoved() {
    const last = lastPageFor(total - 1);
    if (page > last) setPage(last);
    else await comments.mutate();
  }

  async function remove(comment: PostComment) {
    if (!(await confirm({
      title: tc('deleteYourComment'),
      message: tc('itIsRemovedFromThePost'),
      confirmLabel: tc('deleteComment'),
      destructive: true,
    }))) return;
    try {
      await deleteComment(comment.id);
      toast.success(tc('commentDeleted'));
      await afterRemoved();
    } catch (error) {
      toast.error(toFriendlyError(error).message);
    }
  }

  return (
    <section aria-labelledby="comments-heading" className={styles.comments}>
      <h2 id="comments-heading">{tc('commentsTotal', { total })}</h2>
      {comments.error && !data ? (
        <Alert variant="error" hint={toFriendlyError(comments.error).hint} onRetry={() => void comments.mutate()}>
          {tc('weCouldntLoadTheComments')}
        </Alert>
      ) : (data?.comments ?? []).length === 0 ? (
        <p className={styles.meta}>{p(emptyMessages.comments.title)}.</p>
      ) : (
        <ol className={styles.commentList} aria-busy={comments.isValidating || undefined}>
          {data!.comments.map((comment) => {
            const mine = user?.id === comment.author.id;
            const edited = comment.updatedAt > comment.createdAt;
            return (
              <li key={comment.id} className={styles.comment}>
                {/* Final test A12: the author line is a header, and a deleted account (ACC-12) is a muted label. */}
                <p className={styles.commentHead}>
                  {comment.author.name === DELETED_USER ? (
                    <span className={styles.deletedAuthor}>{tc('deletedUser')}</span>
                  ) : (
                    <span className={styles.commentAuthor}>{comment.author.name}</span>
                  )}
                  <span aria-hidden="true">·</span>
                  <time dateTime={comment.createdAt}>{day(comment.createdAt)}</time>
                  {edited ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{tc('edited')}</span>
                    </>
                  ) : null}
                  {/* GEN-10: only its author and admins ever receive a hidden comment; say so to them. */}
                  {comment.isHidden ? <span className="status-badge status-badge-error">{t('hiddenBadge')}</span> : null}
                </p>
                {editingId === comment.id ? (
                  <CommentBox label={tc('editYourComment')} submitLabel={tc('saveComment')} initialText={comment.body}
                    conflictMessage={tc('aModeratorHidThisCommentSo')}
                    onSave={(body) => save(comment, body)} onCancel={() => setEditingId(null)} />
                ) : (
                  <>
                    <p className={styles.commentBody}>{comment.body}</p>
                    <div className={styles.commentActions}>
                      {mine ? (
                        <>
                          <button type="button" className="btn" onClick={() => setEditingId(comment.id)}>{tc('edit')}</button>
                          <button type="button" className="btn btn-danger" onClick={() => void remove(comment)}>{tc('delete')}</button>
                        </>
                      ) : user?.role === 'ADMIN' ? (
                        <>
                          {comment.isHidden ? null : (
                            <AdminHideButton type="COMMENT" id={comment.id} small onHidden={async () => { await comments.mutate(); }} />
                          )}
                          <AdminDeleteButton type="COMMENT" id={comment.id} small onDeleted={afterRemoved} />
                        </>
                      ) : (
                        <ReportButton targetType="COMMENT" targetId={comment.id} label={tc('reportComment')} />
                      )}
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {totalPages > 1 ? <Pagination page={page} totalPages={totalPages} total={total} limit={COMMENTS_PER_PAGE} onPageChange={setPage} /> : null}

      {user ? (
        <CommentBox label={tc('addAComment')} submitLabel={tc('postComment')} clearOnSave onSave={add} />
      ) : (
        <p><Link href={loginUrl(postHref(post.id))}>{tc('logInToComment')}</Link></p>
      )}
    </section>
  );
}

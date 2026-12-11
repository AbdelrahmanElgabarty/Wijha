'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useRef, useState } from 'react';
import { deleteContent, type AdminContentType } from '@/api/admin';
import { useAuth } from '@/components/AuthProvider';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';

const NOUNS: Record<AdminContentType, string> = {
  POST: 'post', COMMENT: 'comment', REVIEW: 'review', ITINERARY: 'itinerary',
};

const CONSEQUENCES: Record<AdminContentType, string> = {
  POST: 'The post is deleted for everyone, with its comments, likes and images.',
  COMMENT: 'The comment is removed from the post for everyone.',
  REVIEW: 'The review will be permanently deleted. The hotel’s rating and review count will be recalculated.',
  ITINERARY: 'The itinerary is deleted for everyone, including its author.',
};

interface AdminDeleteButtonProps {
  type: AdminContentType;
  id: string;
  /** How the item is named in the dialog, for example the post title. */
  name?: string;
  onDeleted: () => Promise<void> | void;
  /** Refresh without claiming success when the server may have processed the request. */
  onUncertain?: () => Promise<void>;
  small?: boolean;
}

/** GEN-10: delete content directly after confirmation. The backend authorizes and audit-logs the request. */
export function AdminDeleteButton(props: AdminDeleteButtonProps) {
  const { user, loading, sessionSignal } = useAuth();
  if (user?.role !== 'ADMIN') return null;
  if (props.type === 'REVIEW' && (loading || user.status !== 'ACTIVE' || user.mustChangePassword)) return null;

  return <DeleteControl key={`${user.id}:${props.type}:${props.id}`} {...props} sessionSignal={sessionSignal} />;
}

function DeleteControl({ type, id, name, onDeleted, onUncertain, small = false, sessionSignal }: AdminDeleteButtonProps & {
  sessionSignal: AbortSignal;
}) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('adminDeleteButton');
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const lifetime = useRef<AbortController | null>(null);
  const noun = NOUNS[type];

  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  async function remove() {
    const control = lifetime.current;
    if (locked.current || !control || control.signal.aborted) return;
    const signal = type === 'REVIEW' ? AbortSignal.any([sessionSignal, control.signal]) : control.signal;
    if (signal.aborted) return;
    locked.current = true;
    let alreadyDeleted = false;
    let request: Promise<void> | undefined;

    async function apply() {
      if (signal.aborted) return;
      setBusy(true);
      try {
        if (type === 'REVIEW') await deleteContent(type, id, signal);
        else await deleteContent(type, id);
      } catch (error) {
        if (!(error instanceof ApiError && error.statusCode === 404)) throw error;
        alreadyDeleted = true;
      }
    }

    try {
      const confirmed = await confirm({
        title: t('deleteThisNounAsAdmin', { noun: p(noun) }),
        message: t('valueConsequencesThisCannotBeUndone', { value: name ? `“${name}”: ` : '', CONSEQUENCES: p(CONSEQUENCES[type]) }),
        confirmLabel: t('deleteNoun', { noun: p(noun) }),
        destructive: true,
        onConfirm: () => (request ??= apply()),
      });
      if (!confirmed || signal.aborted) return;
      toast.success(type === 'REVIEW' && alreadyDeleted ? t('theReviewWasAlreadyGone') : t('theNounWasDeleted', { noun: p(noun) }));
      try {
        await onDeleted();
      } catch {
        toast.error(alreadyDeleted
          ? t('theNounIsGoneButThe', { noun: p(noun) })
          : t('theNounWasDeletedButThe', { noun: p(noun) }));
      }
    } catch (error) {
      if (signal.aborted) return;
      const failure = toFriendlyError(error);
      if (onUncertain && (!failure.status || failure.status >= 500)) {
        toast.error(t('messageWeCouldntConfirmTheDeletion', { message: failure.message }));
        await onUncertain().catch(() => undefined);
      } else {
        toast.error(t('weCouldntDeleteTheNounMessage', { noun: p(noun), message: failure.message }));
      }
    } finally {
      locked.current = false;
      if (!control.signal.aborted) setBusy(false);
    }
  }

  return (
    <button type="button" className={small ? 'btn btn-sm btn-danger' : 'btn btn-danger'} disabled={busy}
      aria-busy={busy || undefined} onClick={() => void remove()}>
      {t('deleteNounAdmin', { noun: p(noun) })}
    </button>
  );
}

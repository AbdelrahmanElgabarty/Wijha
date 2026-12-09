'use client';

import { useState } from 'react';
import { deleteContent, type AdminContentType } from '@/api/admin';
import { useAuth } from '@/components/AuthProvider';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';
import { toFriendlyError } from '@/lib/apiError';

const NOUNS: Record<AdminContentType, string> = { POST: 'post', COMMENT: 'comment', ITINERARY: 'itinerary' };

const CONSEQUENCES: Record<AdminContentType, string> = {
  POST: 'The post is deleted for everyone, with its comments, likes and images.',
  COMMENT: 'The comment is removed from the post for everyone.',
  ITINERARY: 'The itinerary is deleted for everyone, including its author.',
};

/**
 * GEN-10 (row 30): an admin deletes a post, comment or public itinerary directly, after a confirmation. Shown
 * only to admins; the backend checks the role on every call and audit-logs the delete. `onDeleted` runs after
 * the delete (or when it was already gone), for the page to refresh or move on.
 */
export function AdminDeleteButton({ type, id, name, onDeleted, small = false }: {
  type: AdminContentType;
  id: string;
  /** How the item is named in the dialog, for example the post title. */
  name?: string;
  onDeleted: () => Promise<void> | void;
  small?: boolean;
}) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (user?.role !== 'ADMIN') return null;
  const noun = NOUNS[type];

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const confirmed = await confirm({
        title: `Delete this ${noun} as admin?`,
        message: `${name ? `“${name}”: ` : ''}${CONSEQUENCES[type]} This cannot be undone and is recorded in the audit log.`,
        confirmLabel: `Delete ${noun}`,
        destructive: true,
        onConfirm: async () => {
          try {
            await deleteContent(type, id);
          } catch (error) {
            // Already gone (someone else deleted it): the result the admin wanted.
            if (!(error instanceof ApiError && error.statusCode === 404)) throw error;
          }
        },
      });
      if (!confirmed) return;
      toast.success(`The ${noun} was deleted.`);
      await onDeleted();
    } catch (error) {
      toast.error(`We couldn’t delete the ${noun}. ${toFriendlyError(error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={small ? 'btn btn-sm btn-danger' : 'btn btn-danger'} disabled={busy}
      aria-busy={busy || undefined} onClick={() => void remove()}>
      Delete {noun} (admin)
    </button>
  );
}

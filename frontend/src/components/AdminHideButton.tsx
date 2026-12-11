'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useRef, useState } from 'react';
import { hideContent, type AdminContentType } from '@/api/admin';
import { useAuth } from '@/components/AuthProvider';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';

interface AdminHideButtonProps {
  type: AdminContentType;
  id: string;
  /** How the item is named in the dialog, for example the post title. */
  name?: string;
  /** Runs after the content is hidden (or found already gone): refresh the list or leave the page. */
  onHidden: () => Promise<void> | void;
  small?: boolean;
}

/**
 * GEN-10: an admin hides a post, comment, review or itinerary directly, after confirming. The backend
 * hides it through the same code path as resolving a report with HIDE (so it leaves every public list
 * and page the same way), and audit-logs it. Shown next to `AdminDeleteButton`.
 */
export function AdminHideButton(props: AdminHideButtonProps) {
  const { user } = useAuth();
  if (user?.role !== 'ADMIN') return null;
  return <HideControl key={`${user.id}:${props.type}:${props.id}`} {...props} />;
}

function HideControl({ type, id, name, onHidden, small = false }: AdminHideButtonProps) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('adminHide');
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const lifetime = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  async function hide() {
    const control = lifetime.current;
    if (locked.current || !control || control.signal.aborted) return;
    locked.current = true;
    let gone = false;
    let request: Promise<void> | undefined;

    async function apply() {
      setBusy(true);
      try {
        await hideContent(type, id);
      } catch (error) {
        if (toFriendlyError(error).status !== 404) throw error;
        gone = true;
      }
    }

    try {
      const confirmed = await confirm({
        title: t(`title.${type}`),
        message: `${name ? `“${name}”: ` : ''}${t(`message.${type}`)} ${t('kept')}`,
        confirmLabel: t(`confirm.${type}`),
        onConfirm: () => (request ??= apply()),
      });
      if (!confirmed || control.signal.aborted) return;
      toast.success(gone ? t('gone') : t(`done.${type}`));
      try {
        await onHidden();
      } catch {
        toast.error(t('refreshFailed'));
      }
    } catch (error) {
      if (control.signal.aborted) return;
      toast.error(`${t('failed')} ${toFriendlyError(error).message}`);
    } finally {
      locked.current = false;
      if (!control.signal.aborted) setBusy(false);
    }
  }

  return (
    <button type="button" className={small ? 'btn btn-sm' : 'btn'} disabled={busy} aria-busy={busy || undefined}
      onClick={() => void hide()}>
      {t(`button.${type}`)}
    </button>
  );
}

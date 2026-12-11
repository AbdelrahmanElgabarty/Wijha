'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { refreshDeactivatedPages } from './refreshDeactivatedPages';

/**
 * ACC-12: a traveller deactivates their own account after confirming. Only role USER sees it: the backend
 * answers 403 for admins and moderators (GitHub issue #225). Upcoming confirmed bookings block it with a
 * 409 whose message already says what to do, so that message is shown as is. On success the backend has
 * cleared the cookies; we go home, and forget the user locally only once /account has unmounted: doing it
 * here first would make RequireAuth send them to /login?returnTo=/account instead.
 */
export function DeactivateAccount() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('deactivateAccount');
  const { user, resetSession } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const router = useRouter();
  const [failure, setFailure] = useState<FriendlyError | null>(null);
  const deactivated = useRef(false);

  useEffect(
    () => () => {
      if (deactivated.current) resetSession();
    },
    [resetSession],
  );

  if (user?.role !== 'USER') return null;

  async function onDeactivate() {
    setFailure(null);
    try {
      const done = await confirm({
        title: t('dialogTitle'),
        message: t('dialogMessage'),
        confirmLabel: t('button'),
        destructive: true,
        onConfirm: async () => {
          await api('/users/me', { method: 'DELETE', body: { confirm: true }, redirectOn401: false });
        },
      });
      if (!done) return;
      deactivated.current = true;
      // The cached post and author pages must not keep showing this traveller's content (ACC-12).
      await refreshDeactivatedPages().catch(() => undefined);
      toast.success(t('done'));
      router.replace('/');
    } catch (error) {
      const friendly = toFriendlyError(error);
      setFailure(friendly.status === 409 ? { ...friendly, hint: t('stillActive') } : friendly);
    }
  }

  return (
    <div className="deactivate-account">
      <p>{t('intro')}</p>
      {failure ? (
        <Alert variant="error" hint={failure.hint}>
          {failure.message}
        </Alert>
      ) : null}
      <div>
        <button type="button" className="btn btn-danger" onClick={() => void onDeactivate()}>
          {t('button')}
        </button>
      </div>
    </div>
  );
}

'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/Alert';
import type { FriendlyError } from '@/lib/apiError';
import { localizeError } from '@/lib/useFriendlyError';

/**
 * The error state of a server-rendered blog list, with a "Try again" button. The list is loaded on the
 * server, so retrying means rendering the same page (same path and query) again: `router.refresh()` asks
 * the server for a fresh render without a full reload or losing the scroll position.
 */
export function RetryAlert({ error }: { error: FriendlyError }) {
  const t = useTranslations('retryAlert');
  const router = useRouter();
  const { message, hint } = localizeError(error, useTranslations('errors') as never, useLocale());
  return (
    <Alert variant="error" title={t('weCouldntLoadThePosts')} hint={hint} onRetry={() => router.refresh()}>
      {message}
    </Alert>
  );
}

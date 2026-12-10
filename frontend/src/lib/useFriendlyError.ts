'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { toFriendlyError, type FriendlyError } from './apiError';

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** "30 seconds", "2 minutes": the wait a 429 asks for, in the visitor's language. */
function waitText(seconds: number, t: Translate): string {
  if (seconds < 60) return t('wait.seconds', { count: seconds });
  return t('wait.minutes', { count: Math.ceil(seconds / 60) });
}

/**
 * Puts a friendly error into the visitor's language. English keeps what `toFriendlyError` says (including the
 * server's own reason for a 400 or 409). In other languages the server's sentence is English only, so it is replaced
 * by our translated sentence for that kind of failure; field messages from the server stay as they came, because they
 * name a field and cannot be translated reliably. An error a caller wrote itself (no `key`) is shown as written.
 */
export function localizeError(error: FriendlyError, t: Translate, locale: string): FriendlyError {
  const key = error.key;
  if (!key) return error;
  const keepServerText = error.fromServer && locale === 'en';
  const message = keepServerText ? error.message : t(`${key}.message`);
  const hint =
    key === 'tooMany' && error.waitSeconds ? t('tooMany.hintWait', { wait: waitText(error.waitSeconds, t) }) : t(`${key}.hint`);
  return { ...error, message, hint };
}

/** The translated counterpart of `toFriendlyError`, for components. */
export function useFriendlyError(): (input: unknown, now?: number) => FriendlyError {
  const t = useTranslations('errors') as unknown as Translate;
  const locale = useLocale();
  return useCallback((input, now) => localizeError(toFriendlyError(input, now), t, locale), [t, locale]);
}

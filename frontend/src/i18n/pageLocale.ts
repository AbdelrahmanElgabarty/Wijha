import { use } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { toLocale } from './locales';

/**
 * Tells next-intl the language of a server page from its route. Without it `useTranslations` reads the request and
 * the page stops being prerendered. Call it first, before any translation.
 */
export function usePageLocale(params: Promise<{ locale?: string }> | undefined): void {
  if (params) setRequestLocale(toLocale(use(params).locale));
}

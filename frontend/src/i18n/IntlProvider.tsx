'use client';

import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { setServerFormatLocale } from './activeLocale';

/**
 * next-intl's provider, imported from a client file on purpose: the server flavour of `NextIntlClientProvider` reads
 * the request's language, time zone and clock from the config, and that opts every page into dynamic rendering. The
 * root layout already knows the language and the messages, so it passes them and nothing else is read.
 */
export function IntlProvider(props: ComponentProps<typeof NextIntlClientProvider>) {
  if (typeof document === 'undefined' && typeof props.locale === 'string') setServerFormatLocale(props.locale);
  return <NextIntlClientProvider {...props} />;
}

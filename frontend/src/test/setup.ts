import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { testLocale, testTranslator, setTestLocale } from './intl';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales';
import { messagesFor } from '@/i18n/messages';

// next-intl in tests: English messages, no provider needed (see ./intl.ts). A test picks another language with setTestLocale.
vi.mock('next-intl', () => ({
  useTranslations: (namespace?: string) => testTranslator(namespace),
  useLocale: () => testLocale(),
  useMessages: () => messagesFor(testLocale()),
  NextIntlClientProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async (arg?: string | { locale?: string; namespace?: string }) =>
    typeof arg === 'string' || arg === undefined ? testTranslator(arg) : testTranslator(arg.namespace, (arg.locale as Locale | undefined) ?? testLocale()),
  getLocale: async () => testLocale(),
  getMessages: async () => messagesFor(testLocale()),
  setRequestLocale: () => undefined,
}));

afterEach(() => {
  cleanup();
  setTestLocale(DEFAULT_LOCALE);
});

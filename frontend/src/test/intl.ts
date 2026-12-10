import { createTranslator } from 'use-intl/core';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales';
import { messagesFor } from '@/i18n/messages';

/**
 * Tests render components with the English messages unless a test asks for another language, so the many tests that
 * match English text keep passing without a provider around every render.
 */
let current: Locale = DEFAULT_LOCALE;

export function setTestLocale(locale: Locale): void {
  current = locale;
}

export function testLocale(): Locale {
  return current;
}

type Translator = ReturnType<typeof createTranslator>;
const cache = new Map<string, Translator>();

/** One translator per language and namespace, so `t` keeps its identity between renders like the real hook's. */
export function testTranslator(namespace?: string, locale: Locale = current): Translator {
  const key = `${locale}:${namespace ?? ''}`;
  let translator = cache.get(key);
  if (!translator) {
    translator = createTranslator({
      locale,
      messages: messagesFor(locale),
      namespace: namespace as never,
      onError: (error) => {
        throw error;
      },
    });
    cache.set(key, translator);
  }
  return translator;
}

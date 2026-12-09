import { getRequestConfig } from 'next-intl/server';
import { toLocale } from './locales';
import { messagesFor } from './messages';

/**
 * next-intl's per-request setup. The language comes from the route: `src/proxy.ts` turns the NEXT_LOCALE cookie
 * into a hidden `[locale]` segment, so every language keeps its own cached pages. Until the pages move under
 * `app/[locale]` there is no segment and the site stays English.
 * Missing text never breaks a page: `messagesFor` fills it from English.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const locale = toLocale(await requestLocale);
  return { locale, messages: messagesFor(locale) };
});

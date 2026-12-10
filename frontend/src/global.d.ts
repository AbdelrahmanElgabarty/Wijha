import type { Locale } from '@/i18n/locales';
import type { Messages } from '@/i18n/messages';

/** next-intl: a wrong message key or locale fails `tsc`. English (messages/en.json) is the source of the types. */
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: Messages;
  }
}

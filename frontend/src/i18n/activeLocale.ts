import { formattingLocale, isLocale } from './locales';

/**
 * The locale for dates and prices. In the browser it comes from `<html lang>`; English keeps the formats the site
 * always used (`fallback`). On the server there is no document, so the root layout's provider records the language of
 * the page it is drawing (`setServerFormatLocale`) just before the page's own components render. Without that, the
 * server wrote English dates and the browser Arabic or German ones, and React reported a hydration mismatch.
 */
let serverLocale: string | null = null;

export function setServerFormatLocale(locale: string): void {
  serverLocale = locale;
}

export function activeFormatLocale(fallback: string): string {
  const lang = typeof document === 'undefined' ? serverLocale : document.documentElement.lang;
  return isLocale(lang) && lang !== 'en' ? formattingLocale(lang) : fallback;
}

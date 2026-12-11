import { formattingLocale, isLocale } from './locales';

/**
 * The locale for dates and prices in the browser, from `<html lang>`. English keeps the formats the site always used
 * (`fallback`), and so does the server, where the language is not known without reading the request.
 */
export function activeFormatLocale(fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const lang = document.documentElement.lang;
  return isLocale(lang) && lang !== 'en' ? formattingLocale(lang) : fallback;
}

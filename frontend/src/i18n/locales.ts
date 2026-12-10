/**
 * GEN language phase 1: the three site languages. The choice is kept in a cookie (no address change); English is
 * the default and the fallback for any text that has no translation yet.
 */
export const LOCALES = ['en', 'ar', 'de'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** The cookie next-intl's own code also reads; one year, for the whole site. */
export const LOCALE_COOKIE = 'NEXT_LOCALE';
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language named in itself, as the picker shows it. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', ar: 'العربية', de: 'Deutsch' };

/** The short form the compact picker in the header bar shows next to its globe (the full name is in the list). */
export const LOCALE_SHORT_NAMES: Record<Locale, string> = { en: 'EN', ar: 'ع', de: 'DE' };

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Anything unknown (a missing or edited cookie) is English. */
export function toLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function directionOf(locale: Locale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

/**
 * The locale used for numbers and dates. Arabic keeps Latin digits 0-9 (decision 2026-12-09, can change later),
 * so prices, flight numbers and times read the same in every language.
 */
export function formattingLocale(locale: Locale): string {
  return locale === 'ar' ? 'ar-u-nu-latn' : locale;
}

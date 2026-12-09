/**
 * The platform's name in one place: the header logo, page titles and the footer read it from here.
 * Emails and PDFs are English, so the backend copies use the Latin name only (EMAIL_BRAND_NAME, PDF_BRAND_NAME).
 */
export const SITE_NAME = 'Wijha';
/** The Arabic half of the bilingual logo (وجهة, "destination"). */
export const SITE_NAME_AR = 'وجهة';
/** What the site is, kept in full on the home page and in the description. */
export const SITE_TAGLINE = 'Travel planning and booking platform';

/**
 * The name as text in a given language: the Arabic word on Arabic pages, the Latin one elsewhere. The logo is
 * the same bilingual lockup everywhere; this is only for titles and the footer. Messages take it as `{site}`.
 */
export function siteNameFor(locale: string): string {
  return locale === 'ar' ? SITE_NAME_AR : SITE_NAME;
}

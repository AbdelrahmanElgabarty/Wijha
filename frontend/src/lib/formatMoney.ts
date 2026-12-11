import { activeFormatLocale } from '@/i18n/activeLocale';

const FALLBACK = '—';

/** The backend counts every currency as 100 minor units per unit (docs/contracts.md section 3, `FxService.convert`), whatever the currency's real decimals are. */
const MINOR_PER_UNIT = 100;

/**
 * GEN-06: shows an amount the backend sends as integer minor units (`...Cents` plus a `currency` code).
 * `formatMoney(12345, 'USD')` is "$123.45"; `formatMoney(12345, 'JPY')` is "¥123.45". Never pass a float amount.
 * Always two decimals (final test G5): the backend counts 100 minor units for every currency and its PDFs and
 * emails print two decimals, so letting Intl pick the currency's own decimals showed ¥123 on the page for the
 * ¥123.45 on the PDF (and 3 decimals for KWD).
 * A missing or non-integer amount gives "—" instead of "NaN"; an unknown currency code gives "123.45 XYZ".
 */
export function formatMoney(cents: number | null | undefined, currency: string, locale = activeFormatLocale('en-US')): string {
  if (cents === null || cents === undefined || !Number.isInteger(cents)) return FALLBACK;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      cents / MINOR_PER_UNIT,
    );
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

'use client';

import { useLocale, useTranslations } from 'next-intl';
import { isLocale, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_NAMES, LOCALE_SHORT_NAMES, LOCALES, toLocale } from '@/i18n/locales';

/**
 * GEN language phase 1: the language choice. It is kept in a cookie (one year, whole site, no account setting, no
 * change to the address) and the page reloads so the server renders it in the new language. Each language is named in
 * itself, so a visitor who cannot read the current language can still find theirs.
 *
 * `bar` (the header's top bar): compact, a globe and the short code (EN / ع / DE) over an invisible native select,
 * so the list still opens with each full name; the full name joins the code on wide screens (CSS).
 * `drawer` (inside the phone Menu, where the bar has no room): a plain labelled select across the drawer.
 * The header renders both; CSS shows the bar one from 56.25rem and the drawer one below.
 */
export function LanguagePicker({ placement = 'bar' }: { placement?: 'bar' | 'drawer' }) {
  const t = useTranslations('languagePicker');
  const locale = useLocale();

  function onChange(value: string) {
    if (!isLocale(value)) return;
    document.cookie = `${LOCALE_COOKIE}=${value}; Max-Age=${LOCALE_COOKIE_MAX_AGE}; Path=/; SameSite=Lax`;
    window.location.reload();
  }

  const select = (
    <select
      className="language-picker-select"
      value={locale}
      onChange={(event) => onChange(event.target.value)}
      aria-label={t('label')}
    >
      {LOCALES.map((code) => (
        <option key={code} value={code} lang={code}>
          {LOCALE_NAMES[code]}
        </option>
      ))}
    </select>
  );

  if (placement === 'drawer') {
    return (
      <label className="language-picker language-picker-drawer">
        <span className="language-picker-label">{t('label')}</span>
        {select}
      </label>
    );
  }

  const current = toLocale(locale);
  return (
    <span className="language-picker language-picker-bar">
      <span className="language-picker-face" aria-hidden="true">
        <svg className="language-picker-globe" viewBox="0 0 24 24" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
        </svg>
        <span className="language-picker-code" lang={current}>
          {LOCALE_SHORT_NAMES[current]}
        </span>
        <span className="language-picker-name" lang={current}>
          {LOCALE_NAMES[current]}
        </span>
      </span>
      {select}
    </span>
  );
}


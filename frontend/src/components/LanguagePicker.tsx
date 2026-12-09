'use client';

import { useLocale, useTranslations } from 'next-intl';
import { isLocale, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_NAMES, LOCALES } from '@/i18n/locales';

/**
 * GEN language phase 1: the language choice. It is kept in a cookie (one year, whole site, no account setting, no
 * change to the address) and the page reloads so the server renders it in the new language. Each language is named in
 * itself, so a visitor who cannot read the current language can still find theirs.
 */
export function LanguagePicker() {
  const t = useTranslations('languagePicker');
  const locale = useLocale();

  function onChange(value: string) {
    if (!isLocale(value)) return;
    document.cookie = `${LOCALE_COOKIE}=${value}; Max-Age=${LOCALE_COOKIE_MAX_AGE}; Path=/; SameSite=Lax`;
    window.location.reload();
  }

  return (
    <label className="language-picker">
      <span className="visually-hidden">{t('label')}</span>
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
    </label>
  );
}

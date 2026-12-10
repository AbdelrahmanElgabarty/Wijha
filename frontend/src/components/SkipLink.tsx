'use client';

import { useTranslations } from 'next-intl';

/** GEN-14: the first focusable element on every page. It stays off-screen until it receives focus. */
export function SkipLink() {
  const t = useTranslations('nav');
  return (
    <a className="skip-link" href="#main-content">
      {t('skipToContent')}
    </a>
  );
}

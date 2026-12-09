'use client';

import { useTranslations } from 'next-intl';

/** The home page's heading and one-line description, in the visitor's language. */
export function HomeIntro() {
  const t = useTranslations('common');
  return (
    <>
      <h1>{t('siteName')}</h1>
      <p>{t('siteDescription')}</p>
    </>
  );
}

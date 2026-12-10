'use client';

import { useLocale, useTranslations } from 'next-intl';
import { siteNameFor } from '@/lib/brand';

/** The home page's heading and one-line description, in the visitor's language. */
export function HomeIntro() {
  const t = useTranslations('common');
  return (
    <>
      <h1>{t('homeTitle', { site: siteNameFor(useLocale()) })}</h1>
      <p>{t('siteDescription')}</p>
    </>
  );
}

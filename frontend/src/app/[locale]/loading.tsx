'use client';

import { useTranslations } from 'next-intl';
import { Spinner } from '@/components/Spinner';

/** #224: shown while a server-rendered page is loading, inside the normal header and footer. */
export default function Loading() {
  const t = useTranslations('loadingPage');
  return (
    <div className="page-loading">
      <Spinner label={t('label')} />
    </div>
  );
}

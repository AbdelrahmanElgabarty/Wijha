import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NotFoundContent } from '@/components/NotFoundContent';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('notFound');
  const tc = await getTranslations('common');
  return { title: tc('pageTitle', { page: t('metaTitle') }) };
}

/** #224: any address with no page, and any `notFound()` call, shows this inside the normal layout. */
export default function NotFound() {
  return <NotFoundContent />;
}

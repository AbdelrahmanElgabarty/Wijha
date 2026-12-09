import { getTranslations } from 'next-intl/server';
import type { Messages } from './messages';
import { toLocale } from './locales';
import { siteNameFor } from '@/lib/brand';

type PageNamespace = {
  [K in keyof Messages]: Messages[K] extends { metaTitle: string } ? K : never;
}[keyof Messages];

/**
 * "Login | Wijha" in the language of the route. The language is passed in, never read
 * from the request, so a page with a title stays prerendered.
 */
export async function pageTitle(params: Promise<{ locale?: string }>, namespace: PageNamespace): Promise<string> {
  const locale = toLocale((await params).locale);
  const common = await getTranslations({ locale, namespace: 'common' });
  const page = (await getTranslations({ locale, namespace })) as unknown as (key: 'metaTitle') => string;
  return common('pageTitle', { page: page('metaTitle'), site: siteNameFor(locale) });
}

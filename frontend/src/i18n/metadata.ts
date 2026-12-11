import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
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

type MetaKey = keyof Messages['pageMeta'];

/**
 * A page's title ("Flights | Wijha") and description in the language of the route. Like `pageTitle`, it takes the
 * language from `params` so the page stays prerendered; only a not-found file, which gets no params, passes nothing.
 */
export async function pageMetadata(params: Promise<{ locale?: string }> | undefined, title: MetaKey, description?: MetaKey): Promise<Metadata> {
  const locale = toLocale(params ? (await params).locale : await getLocale());
  const t = (await getTranslations({ locale, namespace: 'pageMeta' })) as unknown as (key: MetaKey) => string;
  const common = await getTranslations({ locale, namespace: 'common' });
  return {
    title: common('pageTitle', { page: t(title), site: siteNameFor(locale) }),
    ...(description ? { description: t(description) } : {}),
  };
}

import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { postsKey } from '@/api/blog';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { emptyMessages } from '@/components/emptyMessages';
import { BlogResults } from '@/features/blog/BlogResults';
import { BlogSearchForm } from '@/features/blog/BlogSearchForm';
import { loadPosts } from '@/features/blog/loadPosts';
import { normalizeTag } from '@/features/blog/postForm';
import { firstParam, pageParam, type ParamValue } from '@/features/blog/searchParams';
import styles from '@/features/blog/blog.module.css';
import { toLocale } from '@/i18n/locales';
import { siteNameFor } from '@/lib/brand';

type SearchParams = Promise<Record<string, ParamValue>>;

/** BLG-02/09: the title says what is being searched, so tabs and shared links stay clear. */
export async function generateMetadata({ params: routeParams, searchParams }: { params?: Promise<{ locale?: string }>; searchParams: SearchParams }): Promise<Metadata> {
  const locale = toLocale((await routeParams)?.locale);
  const t = await getTranslations({ locale, namespace: 'pageMeta' });
  const site = siteNameFor(locale);
  const description = t('readTravelStoriesFromOtherTravellers');
  const params = await searchParams;
  const q = firstParam(params.q);
  const tag = firstParam(params.tag);
  const what = q ? t('searchQ', { q }) : tag ? `#${normalizeTag(tag)}` : t('blog');
  const title = `${what} | ${q || tag ? `${t('blog')} | ` : ''}${site}`;
  return {
    title,
    description,
    alternates: { canonical: '/blog' },
    openGraph: { title, description, type: 'website' },
    // Search result pages are not worth indexing; the plain list is.
    robots: q || tag ? { index: false, follow: true } : undefined,
  };
}

/** BLG-02, BLG-08, BLG-09: published posts, newest first, with search, a tag filter and pagination. Rendered on each request. */
export default async function BlogPage({ params: routeParams, searchParams }: { params?: Promise<{ locale?: string }>; searchParams: SearchParams }) {
  setRequestLocale(toLocale((await routeParams)?.locale));
  const t = await getTranslations('blogPage');
  const params = await searchParams;
  const q = firstParam(params.q);
  // Row 34: "#Cairo" typed in the filter box is the tag "cairo".
  const tag = normalizeTag(firstParam(params.tag));
  const page = pageParam(params.page);
  const result = await loadPosts(postsKey({ q, tag, page: page > 1 ? page : undefined }));
  const filtered = Boolean(q || tag);

  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('blog') }]} />
      <PageHeader title={t('blog')} description={t('readAndShareTravelStories')}
        action={<Link className="btn btn-primary" href="/blog/new">{t('writeAPost')}</Link>} />
      <BlogSearchForm q={q} tag={tag} />
      {filtered ? (
        <p className={styles.filters} aria-live="polite">
          {t('showingPosts')}{q ? <> {t('matchingQ', { q })}</> : null}{tag ? <> {t('taggedTag', { tag })}</> : null}.
          <Link href="/blog">{t('clearSearch')}</Link>
        </p>
      ) : null}
      <BlogResults result={result} basePath="/blog" query={{ q, tag }}
        empty={filtered
          ? { ...emptyMessages.postSearch, action: { label: t('showAllPosts'), href: '/blog' } }
          : { ...emptyMessages.posts, action: { label: t('writeAPost'), href: '/blog/new' } }} />
    </>
  );
}

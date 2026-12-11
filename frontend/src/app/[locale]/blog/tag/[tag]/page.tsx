import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TAG_MAX_LENGTH, tagHref, tagPostsKey } from '@/api/blog';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { BlogResults } from '@/features/blog/BlogResults';
import { loadPosts } from '@/features/blog/loadPosts';
import { normalizeTag } from '@/features/blog/postForm';
import { pageParam, type ParamValue } from '@/features/blog/searchParams';
import { toLocale } from '@/i18n/locales';
import { siteNameFor } from '@/lib/brand';

type Params = Promise<{ tag: string; locale?: string }>;
type SearchParams = Promise<Record<string, ParamValue>>;


/** Tags are stored trimmed and lower-case, so the page matches them the same way. Invalid tags give 404. */
function readTag(raw: string): string {
  let text = raw;
  try {
    text = decodeURIComponent(raw);
  } catch {
    // Already decoded and contains a bare "%": use it as it is.
  }
  const tag = normalizeTag(text);
  if (!tag || tag.length > TAG_MAX_LENGTH) notFound();
  return tag;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const tag = readTag((await params).tag);
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'pageMeta' });
  const title = `#${tag} | ${t('blog')} | ${siteNameFor(locale)}`;
  const description = t('travelStoriesTaggedTag', { tag });
  return {
    title,
    description,
    alternates: { canonical: tagHref(tag) },
    openGraph: { title, description, type: 'website' },
  };
}

/** BLG-08: every published post with one tag, reached by clicking a tag. Rendered on each request. */
export default async function TagPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  setRequestLocale(toLocale((await params).locale));
  setRequestLocale(toLocale((await params).locale));
  const t = await getTranslations('blogTagPageDetail');
  const tag = readTag((await params).tag);
  const page = pageParam((await searchParams).page);
  // The backend answers 400 for a tag it rejects; to a reader that tag page simply doesn't exist.
  const result = await loadPosts(tagPostsKey(tag, { page: page > 1 ? page : undefined }), { notFoundOnBadInput: true });

  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('blog'), href: '/blog' }, { label: `#${tag}` }]} />
      <PageHeader title={t('postsTaggedTag', { tag })} description={t('travelStoriesThatUseThisTag')}
        action={<Link className="btn" href="/blog">{t('allPosts')}</Link>} />
      <BlogResults result={result} basePath={tagHref(tag)}
        empty={{ icon: '🏷️', title: t('noPostsTaggedTagYet', { tag }), description: t('tryAnotherTagOrBrowseEvery'),
          action: { label: t('showAllPosts'), href: '/blog' } }} />
    </>
  );
}

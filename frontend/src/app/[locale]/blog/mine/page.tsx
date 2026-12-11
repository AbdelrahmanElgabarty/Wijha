import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { RequireAuth } from '@/components/RequireAuth';
import { MyPosts } from '@/features/blog/MyPosts';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return { ...(await pageMetadata(params, 'myPostsBlog')), robots: { index: false } };
}

/** BLG-03: my own posts with their status, drafts included. */
export default function MyPostsPage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('blogMinePage');
  return (
    <RequireAuth>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('blog'), href: '/blog' }, { label: t('myPosts') }]} />
      <PageHeader title={t('myPosts')} description={t('yourDraftsAndPublishedPostsNewest')}
        action={<Link className="btn btn-primary" href="/blog/new">{t('writeAPost')}</Link>} />
      <MyPosts />
    </RequireAuth>
  );
}

import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { RequireAuth } from '@/components/RequireAuth';
import { PostEditor } from '@/features/blog/PostEditor';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return { ...(await pageMetadata(params, 'writeAPostBlog')), robots: { index: false } };
}

/** BLG-01: write a new post. Any signed-in user may post; the editor itself is a client component. */
export default function NewPostPage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('blogNewPage');
  return (
    <RequireAuth>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('blog'), href: '/blog' }, { label: t('writeAPost') }]} />
      <PageHeader title={t('writeAPost')} description={t('saveItAsADraftTo')} />
      <PostEditor />
    </RequireAuth>
  );
}

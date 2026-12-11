import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireAuth } from '@/components/RequireAuth';
import { EditPost } from '@/features/blog/EditPost';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return { ...(await pageMetadata(params, 'editPostBlog')), robots: { index: false } };
}

/** BLG-04: edit one of my posts. `[slug]` holds the post id (posts have no slug). Only the author can load it. */
export default async function EditPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <RequireAuth>
      <EditPost id={slug} />
    </RequireAuth>
  );
}

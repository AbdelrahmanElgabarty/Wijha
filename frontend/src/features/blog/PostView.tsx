import { useTranslations } from 'next-intl';
import { UploadedImage } from '@/components/UploadedImage';
import Link from 'next/link';
import { authorHref, tagHref, type PostDetail } from '@/api/blog';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { formatInZone } from '@/lib/formatInZone';
import { PostEngagement } from './engagement/PostEngagement';
import { ItineraryCard } from './itinerary/ItineraryCard';
import styles from './blog.module.css';

const day = (iso: string) => formatInZone(iso, 'UTC', { dateOnly: true });

/** The post text as paragraphs: a blank line starts a new paragraph, a single line break is kept. */
function paragraphs(body: string): string[] {
  return body.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
}

/**
 * BLG-02: one published post with title, author, date, text, tags, images, like count and comments.
 * Rendered on the server; the text is plain text (React escapes it), never HTML from the author.
 */
export function PostView({ post }: { post: PostDetail }) {
  const t = useTranslations('postView');
  const date = post.publishedAt ?? post.createdAt;
  return (
    <article>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('blog'), href: '/blog' }, { label: post.title }]} />
      <PageHeader title={post.title} />
      <p className={styles.meta}>
        {/* Row 35 (BLG-12): the author's name opens their page. */}
        {t('by')} <Link href={authorHref(post.author.id)}>{post.author.name}</Link> · <time dateTime={date}>{day(date)}</time>
      </p>
      {post.tags.length > 0 ? (
        <ul className={styles.tags} aria-label={t('tags')}>
          {post.tags.map((tag) => (
            <li key={tag}><Link className={styles.tag} href={tagHref(tag)}>#{tag}</Link></li>
          ))}
        </ul>
      ) : null}

      <div className={styles.postBody}>
        {paragraphs(post.body).map((text, index) => <p key={index}>{text}</p>)}
      </div>

      {post.images.length > 0 ? (
        <ul className={styles.gallery} aria-label={t('images')}>
          {post.images.map((image, index) => (
            <li key={image.id}>
              <UploadedImage src={image.url} alt={t('imageIndexOfImagecountFromTitle', { index: index + 1, imageCount: post.images.length, title: post.title })}
                width={800} height={600} unoptimized className={styles.galleryImage} />
            </li>
          ))}
        </ul>
      ) : null}

      {/* BLG-13 (bonus): the backend fills this only while the attached itinerary is public. */}
      {post.itinerary ? <ItineraryCard itinerary={post.itinerary} /> : null}

      {/* BLG-05/06/07: like, comment and report run in the browser; the first page of comments still arrives in this HTML. */}
      <PostEngagement post={post} />

      <p><Link href="/blog">{t('backToAllPosts')}</Link></p>
    </article>
  );
}

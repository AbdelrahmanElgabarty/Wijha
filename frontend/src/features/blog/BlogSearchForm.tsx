import { useTranslations } from 'next-intl';
import { POST_SEARCH_MAX_LENGTH, TAG_MAX_LENGTH } from '@/api/blog';
import styles from './blog.module.css';

/**
 * BLG-09 search and BLG-08 tag filter. A plain GET form: submitting it loads `/blog?q=…&tag=…`, which the
 * server renders, so it also works before JavaScript loads. A blank field arrives as an empty value,
 * which the page ignores.
 */
export function BlogSearchForm({ q, tag }: { q: string; tag: string }) {
  const t = useTranslations('blogSearchForm');
  return (
    <form role="search" action="/blog" method="get" className={styles.search}>
      <label>
        {t('searchPosts')}
        <input type="search" name="q" defaultValue={q} maxLength={POST_SEARCH_MAX_LENGTH}
          placeholder={t('titleTagOrAuthor')} />
      </label>
      <label>
        {t('tag')}
        <input type="text" name="tag" defaultValue={tag} maxLength={TAG_MAX_LENGTH} placeholder={t('eGCairo')} />
      </label>
      <button type="submit" className="btn btn-primary">{t('searchPosts')}</button>
    </form>
  );
}

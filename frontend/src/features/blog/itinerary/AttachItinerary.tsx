'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, useState } from 'react';
import { attachItinerary, type Post } from '@/api/blog';
import { allKey, fetchAll, type AllItems } from '@/api/referenceData';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/components/ToastProvider';
import { ITINERARIES_PATH, type ItineraryRow } from '@/features/itineraries/api';
import { formatCalendarDate, formatDayCount } from '@/features/itineraries/format';
import styles from '../blog.module.css';

export interface AttachItineraryProps {
  postId: string;
  /** The itinerary attached now, or null. */
  itineraryId: string | null;
  /** Called with the saved post, so the editor keeps its copy current. */
  onSaved: (post: Post) => void;
}

/**
 * BLG-13 (bonus): pick one of my public itineraries to show on this post, or remove it. Only public itineraries are
 * offered because readers can see only those; an attached itinerary that was later made private is still listed so
 * the author knows why readers no longer see it.
 */
export function AttachItinerary({ postId, itineraryId, onSaved }: AttachItineraryProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('attachItinerary');
  const id = useId();
  const toast = useToast();
  const mine = useApi<AllItems<ItineraryRow>>(allKey(ITINERARIES_PATH), { fetcher: fetchAll });
  const [choice, setChoice] = useState(itineraryId ?? '');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const all = mine.data?.items ?? [];
  const current = all.find((row) => row.id === itineraryId);
  const options = all.filter((row) => row.visibility === 'PUBLIC' && !row.isHidden);
  if (current && !options.includes(current)) options.unshift(current);

  async function save(next: string | null) {
    setSaving(true);
    setFailure(null);
    try {
      const post = await attachItinerary(postId, next);
      onSaved(post);
      setChoice(next ?? '');
      toast.success(next ? t('itineraryAttachedToThePost') : t('itineraryRemovedFromThePost'));
    } catch (error) {
      setFailure(toFriendlyError(error).message);
    } finally {
      setSaving(false);
    }
  }

  let body;
  if (mine.isLoading) {
    body = <Skeleton lines={2} />;
  } else if (mine.error) {
    const friendly = toFriendlyError(mine.error);
    body = <Alert variant="error" hint={friendly.hint} onRetry={() => void mine.mutate()}>{t('weCouldntLoadYourItineraries')}</Alert>;
  } else if (options.length === 0) {
    body = (
      <p className="field-hint">
        {t('youHaveNoPublicItinerariesYet')} <Link href="/itineraries">{t('makeOneOfYourItinerariesPublic')}</Link> {t('toAttachIt')}
      </p>
    );
  } else {
    body = (
      <>
        <div className="field">
          <label className="field-label" htmlFor={id}>{t('itineraryToShowOnThisPost')}</label>
          <select id={id} className="field-input" value={choice} disabled={saving} onChange={(event) => setChoice(event.target.value)}>
            <option value="">{t('noItinerary')}</option>
            {options.map((row) => (
              <option key={row.id} value={row.id}>
                {row.title} · {formatCalendarDate(row.startDate)} · {p(formatDayCount(row.dayCount))}
                {row.visibility !== 'PUBLIC' || row.isHidden ? ` ${t('notPublicReadersDoNotSee')}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.commentActions}>
          <button type="button" className="btn btn-primary" disabled={saving || !choice || choice === (itineraryId ?? '')}
            onClick={() => void save(choice)}>
            {itineraryId ? t('changeItinerary') : t('attachItinerary')}
          </button>
          {itineraryId ? (
            <button type="button" className="btn" disabled={saving} onClick={() => void save(null)}>{t('removeItinerary')}</button>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <section className={styles.attachItinerary} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="field-label">{t('tripItineraryOptional')}</h2>
      {failure ? <Alert variant="error">{failure}</Alert> : null}
      {body}
    </section>
  );
}

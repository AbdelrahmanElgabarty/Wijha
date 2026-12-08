'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { attachItinerary, type Post } from '@/api/blog';
import { allKey, fetchAll, type AllItems } from '@/api/referenceData';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/components/ToastProvider';
import { toFriendlyError } from '@/lib/apiError';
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
      toast.success(next ? 'Itinerary attached to the post.' : 'Itinerary removed from the post.');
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
    body = <Alert variant="error" hint={friendly.hint} onRetry={() => void mine.mutate()}>We couldn&apos;t load your itineraries.</Alert>;
  } else if (options.length === 0) {
    body = (
      <p className="field-hint">
        You have no public itineraries yet. <Link href="/itineraries">Make one of your itineraries public</Link> to attach it.
      </p>
    );
  } else {
    body = (
      <>
        <div className="field">
          <label className="field-label" htmlFor={id}>Itinerary to show on this post</label>
          <select id={id} className="field-input" value={choice} disabled={saving} onChange={(event) => setChoice(event.target.value)}>
            <option value="">No itinerary</option>
            {options.map((row) => (
              <option key={row.id} value={row.id}>
                {row.title} · {formatCalendarDate(row.startDate)} · {formatDayCount(row.dayCount)}
                {row.visibility !== 'PUBLIC' || row.isHidden ? ' (not public: readers do not see it)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.commentActions}>
          <button type="button" className="btn btn-primary" disabled={saving || !choice || choice === (itineraryId ?? '')}
            onClick={() => void save(choice)}>
            {itineraryId ? 'Change itinerary' : 'Attach itinerary'}
          </button>
          {itineraryId ? (
            <button type="button" className="btn" disabled={saving} onClick={() => void save(null)}>Remove itinerary</button>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <section className={styles.attachItinerary} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="field-label">Trip itinerary (optional)</h2>
      {failure ? <Alert variant="error">{failure}</Alert> : null}
      {body}
    </section>
  );
}

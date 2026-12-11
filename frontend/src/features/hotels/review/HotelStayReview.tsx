'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { createHotelReview, deleteHotelReview, updateHotelReview, type StayReview } from '@/api/hotelReviews';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';
import { formatInZone } from '@/lib/formatInZone';
import { ReviewForm } from './ReviewForm';
import { EMPTY_REVIEW, formToNewReview, formToReviewUpdate, reviewToForm, type ReviewFormValues } from './reviewFormRules';
import styles from './review.module.css';

export interface HotelStayReviewProps {
  bookingId: string;
  /** The review this stay already has, when the backend sends it; null otherwise. */
  initialReview: StayReview | null;
  /** Called after any change, so the reservation page can reload its data. */
  onChanged?: () => void;
}

/**
 * HTL-23: on a completed stay, write one review (1-5 stars and optional text), then edit or delete it.
 * The page shows this section only for a COMPLETED reservation; the backend checks that again.
 */
export function HotelStayReview({ bookingId, initialReview, onChanged }: HotelStayReviewProps) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelStayReview');
  const toast = useToast();
  const confirm = useConfirm();
  const [review, setReview] = useState<StayReview | null>(initialReview);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // HTL-23: one review per reservation. A 409 on create means it exists, but this page does not know it yet.
  const [alreadyReviewed, setAlreadyReviewed] = useState(false);

  async function create(values: ReviewFormValues) {
    try {
      const created = await createHotelReview(bookingId, formToNewReview(values));
      setReview(created);
      toast.success(t('thankYouYourReviewIsPublished'));
      onChanged?.();
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 409) {
        setAlreadyReviewed(true);
        return;
      }
      throw error; // ReviewForm shows every other failure next to the form
    }
  }

  async function update(values: ReviewFormValues) {
    if (!review) return;
    const updated = await updateHotelReview(review.id, formToReviewUpdate(values));
    setReview(updated);
    setEditing(false);
    toast.success(t('yourReviewIsUpdated'));
    onChanged?.();
  }

  async function remove() {
    if (!review) return;
    if (!(await confirm({
      title: t('deleteYourReview'),
      message: t('yourRatingAndReviewAreRemoved'),
      confirmLabel: t('deleteReview'),
      destructive: true,
    }))) return;
    setDeleting(true);
    setProblem(null);
    try {
      await deleteHotelReview(review.id);
      setReview(null);
      toast.success(t('yourReviewIsDeleted'));
      onChanged?.();
    } catch (error) {
      setProblem(toFriendlyError(error).message);
    } finally {
      setDeleting(false);
    }
  }

  let body;
  if (review && !editing) {
    body = (
      <>
        <p className={styles.ownStars}>
          <span aria-hidden="true">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>
          <span className={styles.starLabel}>{t('ratingOutOf5Stars', { rating: review.rating })}</span>
        </p>
        {review.comment ? <p className={styles.comment}>{review.comment}</p> : <p className={styles.muted}>{t('noWrittenReview')}</p>}
        <p className={styles.muted}>{t('written')} <time dateTime={review.createdAt}>{formatInZone(review.createdAt, 'UTC', { dateOnly: true })}</time></p>
        <div className={styles.actions}>
          <button type="button" className="btn" disabled={deleting} onClick={() => { setProblem(null); setEditing(true); }}>{t('editReview')}</button>
          <button type="button" className="btn btn-danger" disabled={deleting} onClick={() => void remove()}>{t('deleteReview')}</button>
        </div>
      </>
    );
  } else if (review) {
    body = <ReviewForm key={`edit-${review.id}`} defaultValues={reviewToForm(review)} submitLabel={t('saveReview')}
      onSave={update} onCancel={() => setEditing(false)} />;
  } else if (alreadyReviewed) {
    body = <Alert variant="info">{t('youHaveAlreadyReviewedThisStay')}</Alert>;
  } else {
    body = (
      <>
        <p className={styles.muted}>{t('howWasYourStayYourRating')}</p>
        <ReviewForm key="new" defaultValues={EMPTY_REVIEW} submitLabel={t('submitReview')} onSave={create} />
      </>
    );
  }

  return (
    <section className={`card ${styles.section}`} aria-labelledby="stay-review-heading">
      <h2 id="stay-review-heading">{review ? t('yourReview') : t('reviewYourStay')}</h2>
      {problem ? <Alert variant="error">{problem}</Alert> : null}
      {body}
    </section>
  );
}

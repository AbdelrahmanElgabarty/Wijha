'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { hotelReviewsKey, replyToHotelReview, type HotelReview, type HotelReviewsResponse } from '@/api/hotels';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { formatInZone } from '@/lib/formatInZone';
import styles from './hotelModerator.module.css';

const REVIEW_PAGE_SIZE = 10;
const REPLY_MAX_LENGTH = 1000;

export function HotelModeratorReviewsClient() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelModeratorReviewsClient');
  const { user, loading } = useAuth();
  const hotelId = user?.role === 'HOTEL_MODERATOR' ? user.hotelId ?? null : null;
  const [page, setPage] = useState(1);
  const list = useApi<HotelReviewsResponse>(
    hotelId ? hotelReviewsKey(hotelId, { page, limit: REVIEW_PAGE_SIZE }) : null,
  );
  const friendly = list.error ? toFriendlyError(list.error) : null;

  if (loading && !hotelId) {
    return <p role="status" aria-busy="true">{t('loadingYourHotelReviews')}</p>;
  }

  if (!hotelId) {
    return (
      <>
        <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('reviews') }]} />
        <PageHeader title={t('reviews')} description={t('readAndReplyToGuestReviews')} />
        <Alert variant="error">{t('yourModeratorAccountIsNotLinked')}</Alert>
      </>
    );
  }

  const saveReply = async (reviewId: string, reply: string) => {
    const updated = await replyToHotelReview(reviewId, { reply });
    void list.mutate(
      (current) => current
        ? {
            ...current,
            reviews: {
              ...current.reviews,
              items: current.reviews.items.map((item) => item.id === reviewId ? updated : item),
            },
          }
        : current,
      { revalidate: false },
    );
    return updated;
  };

  return (
    <>
      <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('reviews') }]} />
      <PageHeader title={t('reviews')} description={t('readAndReplyOnceToGuest')} />

      <section className={styles.card} aria-label={t('guestReviews')}>
        {list.error && !list.data && friendly ? (
          <Alert
            variant="error"
            title={t('weCouldntLoadTheReviews')}
            hint={friendly.hint}
            onRetry={friendly.retryable ? () => void list.mutate() : undefined}
          >
            {friendly.message}
          </Alert>
        ) : null}

        {!list.data && list.isLoading ? (
          <div role="status" aria-busy="true">
            {t('loadingGuestReviews')}
            <Skeleton lines={3} />
            <Skeleton lines={3} />
          </div>
        ) : null}

        {list.data && list.error && friendly ? (
          <Alert
            variant="error"
            title={t('theseReviewsMayBeOutOf')}
            hint={friendly.hint}
            onRetry={friendly.retryable ? () => void list.mutate() : undefined}
          >
            {friendly.message}
          </Alert>
        ) : null}

        {list.data && list.data.reviewCount === 0 ? (
          <EmptyState
            title={t('noReviewsYet')}
            description={t('guestReviewsWillAppearHereAfter')}
          />
        ) : null}

        {list.data && list.data.reviewCount > 0 ? (
          <>
            <ul className={styles.reviewList}>
              {list.data.reviews.items.map((review) => (
                <HotelModeratorReviewItem key={review.id} review={review} onReply={saveReply} />
              ))}
            </ul>
            {list.data.reviews.totalPages > 1 ? (
              <Pagination {...list.data.reviews} onPageChange={setPage} />
            ) : null}
          </>
        ) : null}
      </section>
    </>
  );
}

function HotelModeratorReviewItem({
  review,
  onReply,
}: {
  review: HotelReview;
  onReply: (reviewId: string, reply: string) => Promise<HotelReview>;
}) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelModeratorReviewsClient');
  const replyId = useId();
  const [reply, setReply] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ReturnType<typeof toFriendlyError> | null>(null);
  const [savedReview, setSavedReview] = useState<HotelReview | null>(null);
  const replyError = error?.fieldErrors.reply;
  const currentReview = savedReview ?? review;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const saved = await onReply(review.id, reply);
      setSavedReview(saved);
    } catch (reason) {
      setError(toFriendlyError(reason));
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className={styles.reviewCard}>
      <article>
        <header className={styles.reviewHeader}>
          <h2>{currentReview.authorName}</h2>
          <time dateTime={currentReview.createdAt}>
            {formatInZone(currentReview.createdAt, 'UTC', { dateOnly: true })}
          </time>
        </header>
        <p className={styles.reviewRating} aria-label={t('ratingOutOf5Stars', { rating: currentReview.rating })}>
          {t('ratingOutOf5Stars', { rating: currentReview.rating })}
        </p>
        <p className={styles.reviewComment}>{currentReview.comment || t('noWrittenReview')}</p>

        {currentReview.reply ? (
          <div className={styles.reviewReply}>
            <strong>{t('hotelReply')}</strong>
            <p>{currentReview.reply}</p>
          </div>
        ) : (
          <form className={styles.replyForm} onSubmit={submit}>
            <label className="field-label" htmlFor={replyId}>{t('yourReply')}</label>
            <textarea
              id={replyId}
              className="field-input"
              aria-label={t('replyToAuthornameSReview', { authorName: currentReview.authorName })}
              aria-invalid={replyError ? true : undefined}
              aria-describedby={replyError ? `${replyId}-error` : undefined}
              maxLength={REPLY_MAX_LENGTH}
              required
              rows={4}
              value={reply}
              onChange={(event) => {
                setReply(event.target.value);
                setError(null);
              }}
            />
            {replyError ? (
              <span className="field-error" id={`${replyId}-error`}>{replyError}</span>
            ) : null}
            {error && !error.fieldErrors.reply ? (
              <Alert
                variant="error"
                title={t('couldNotSaveReply')}
                hint={error.status === 409 ? t('eachReviewAcceptsOneReplyOnly') : error.hint}
              >
                {error.message}
              </Alert>
            ) : null}
            <button className="btn btn-primary" type="submit" disabled={!reply.trim() || saving}>
              {saving ? t('sending') : t('sendReplyToAuthorname', { authorName: currentReview.authorName })}
            </button>
          </form>
        )}
      </article>
    </li>
  );
}

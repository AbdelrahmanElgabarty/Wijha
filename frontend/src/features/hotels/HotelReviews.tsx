'use client';

import { usePhrase } from '@/i18n/phrases';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useSWRConfig } from 'swr';
import {
  getHotelReviews, hotelDetailsKey, hotelReviewsKey, type HotelDetails, type HotelReviewsResponse,
} from '@/api/hotels';
import { useApi } from '@/api/useApi';
import { AdminDeleteButton } from '@/components/AdminDeleteButton';
import { AdminHideButton } from '@/components/AdminHideButton';
import { Alert } from '@/components/Alert';
import { EmptyState } from '@/components/EmptyState';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { formatInZone } from '@/lib/formatInZone';
import { hotelStars } from './hotelDetails';
import styles from './hotel-details.module.css';

const REVIEW_PAGE_SIZE = 10;

export function HotelReviews({ hotelId, hotel }: { hotelId: string; hotel: HotelDetails }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelReviews');
  const p = usePhrase();
  const [page, setPage] = useState(1);
  const [refreshError, setRefreshError] = useState<unknown>(null);
  const { mutate: mutateCache } = useSWRConfig();
  const query = { page, limit: REVIEW_PAGE_SIZE };
  const key = hotelReviewsKey(hotelId, query);
  const { data, error, isLoading, mutate } = useApi<HotelReviewsResponse>(key);
  const friendly = error || refreshError ? toFriendlyError(error ?? refreshError) : null;
  const lastPage = Math.max(1, data?.reviews.totalPages ?? 1);
  if (data && page > lastPage) setPage(lastPage);

  async function refreshReviews() {
    const reviewsPath = hotelReviewsKey(hotelId);
    const detailsPath = hotelDetailsKey(hotelId);
    const searchPath = '/api/hotels/search';
    const matches = (cachedKey: unknown, path: string) => typeof cachedKey === 'string'
      && (cachedKey === path || cachedKey.startsWith(`${path}?`));
    // Reviews shift across pages. A rating change can also affect search filters and ordering.
    const related = mutateCache(
      (cachedKey) => (cachedKey !== key && matches(cachedKey, reviewsPath)) || matches(cachedKey, searchPath),
      undefined, { revalidate: true },
    );
    try {
      const latest = await mutateCache(key, getHotelReviews(hotelId, query), { revalidate: false });
      if (latest) {
        await mutateCache<HotelDetails>(
          (cachedKey) => matches(cachedKey, detailsPath),
          (cached) => cached && { ...cached, averageRating: latest.averageRating, reviewCount: latest.reviewCount },
        );
      }
      setRefreshError(null);
    } catch (failure) {
      setRefreshError(failure);
      throw failure;
    } finally {
      await related;
    }
  }
  // The review endpoint is the freshest summary; its null means "no ratings", so don't fall back then.
  const averageRating = data ? data.averageRating : hotel.averageRating;
  const reviewCount = data ? data.reviewCount : hotel.reviewCount;

  return (
    <section className={styles.section} aria-labelledby="hotel-reviews-title">
      <div className={styles.sectionHeading}>
        <div>
          <h2 id="hotel-reviews-title">{t('guestReviews')}</h2>
          <p className={styles.muted}>
            {averageRating === null ? t('noGuestRatingsYet') : t('averageratingOutOf5', { averageRating: averageRating.toFixed(1) })}
            {' · '}
            {p(`${reviewCount} ${reviewCount === 1 ? 'review' : 'reviews'}`)}
          </p>
        </div>
      </div>

      {friendly && !data ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadTheReviews')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => void mutate() : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {!data && isLoading ? (
        <div className={styles.reviewList} aria-busy="true" aria-label={t('guestReviews')}>
          <Skeleton lines={3} />
          <Skeleton lines={3} />
        </div>
      ) : null}

      {data && friendly ? (
        <Alert
          variant="error"
          title={t('theseReviewsMayBeOutOf')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => {
            if (refreshError) void refreshReviews().catch(() => undefined);
            else void mutate();
          } : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {data && data.reviewCount === 0 ? (
        <EmptyState title={t('noReviewsYet')} description={t('guestReviewsWillAppearHereAfter')} />
      ) : null}

      {data && data.reviewCount > 0 ? (
        <>
          <ul className={styles.reviewList}>
            {data.reviews.items.map((review) => (
              <li className={styles.review} key={review.id}>
                <div className={styles.reviewHeading}>
                  <strong>{review.authorName}</strong>
                  <time dateTime={review.createdAt}>{formatInZone(review.createdAt, 'UTC', { dateOnly: true })}</time>
                </div>
                <p className={styles.reviewStars} aria-label={t('ratingOutOf5Stars', { rating: review.rating })}>
                  <span aria-hidden="true">{hotelStars(review.rating)}</span>
                </p>
                <p className={styles.reviewComment}>{review.comment || t('noWrittenReview')}</p>
                {review.reply ? (
                  <div className={styles.reviewReply}>
                    <strong>{t('hotelReply')}</strong>
                    <p>{review.reply}</p>
                  </div>
                ) : null}
                {/* GEN-10: hiding keeps the review but drops it from this list and from the hotel rating. */}
                <div className="row-actions">
                  <AdminHideButton
                    type="REVIEW"
                    id={review.id}
                    name={`${review.authorName} · ${p(`${review.rating} out of 5 stars`)}`}
                    small
                    onHidden={refreshReviews}
                  />
                  <AdminDeleteButton
                    type="REVIEW"
                    id={review.id}
                    name={`${review.authorName} · ${p(`${review.rating} out of 5 stars`)}`}
                    small
                    onDeleted={refreshReviews}
                    onUncertain={refreshReviews}
                  />
                </div>
              </li>
            ))}
          </ul>
          {data.reviews.totalPages > 1 ? (
            <Pagination {...data.reviews} onPageChange={setPage} />
          ) : null}
        </>
      ) : null}
    </section>
  );
}

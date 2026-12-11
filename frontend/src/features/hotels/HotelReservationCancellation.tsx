'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  cancelHotelBooking,
  hotelBookingCancellationPreviewKey,
  type HotelBookingDetails,
  type HotelCancellationPreview,
  type HotelCancellationResult,
} from '@/api/hotelBookings';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { Spinner } from '@/components/Spinner';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiError } from '@/lib/api';
import { toFriendlyError, type FriendlyError } from '@/lib/apiError';
import { formatMoney } from '@/lib/formatMoney';
import styles from './hotel-reservations.module.css';

function daysBeforeCheckIn(days: number): string {
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(days);
  return `${formatted} ${days === 1 ? 'day' : 'days'}`;
}

function refundPercent(preview: HotelCancellationPreview): number {
  if (preview.totalCents === 0) return 0;
  return Math.round((preview.refundCents / preview.totalCents) * 100);
}

function cancellationError(failure: unknown): { error: FriendlyError; canRetryRefund: boolean } {
  if (failure instanceof ApiError && failure.statusCode === 503) {
    return {
      error: {
        message: 'Your reservation was cancelled and its rooms were released, but the refund could not be issued.',
        hint: 'Retry to complete the refund. This request is safe to repeat.',
        fieldErrors: {},
        retryable: true,
        status: failure.statusCode,
      },
      canRetryRefund: true,
    };
  }
  return { error: toFriendlyError(failure), canRetryRefund: false };
}

export function HotelReservationCancellation({
  id,
  bookingStatus,
  onCancelled,
  onCancellationPendingRefund,
  refundDueCents,
}: {
  id: string;
  bookingStatus: HotelBookingDetails['status'];
  onCancelled: (result: HotelCancellationResult) => void;
  onCancellationPendingRefund: () => void;
  /** Set when the loaded reservation is cancelled and its refund was never issued. */
  refundDueCents?: number;
}) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelReservationCancellation');
  const confirm = useConfirm();
  const [result, setResult] = useState<HotelCancellationResult | null>(null);
  const [actionError, setActionError] = useState<FriendlyError | null>(
    (refundDueCents ?? 0) > 0 ? cancellationError(new ApiError(503, 'Service Unavailable')).error : null,
  );
  const [canRetryRefund, setCanRetryRefund] = useState((refundDueCents ?? 0) > 0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [amountChanged, setAmountChanged] = useState(false);
  const previewKey = bookingStatus === 'CONFIRMED' && !result ? hotelBookingCancellationPreviewKey(id) : null;
  const preview = useApi<HotelCancellationPreview>(previewKey);
  const previewError = preview.error ? toFriendlyError(preview.error) : null;

  async function submitCancellation(expectedRefundCents?: number) {
    setActionError(null);
    setIsSubmitting(true);
    setAmountChanged(false);
    try {
      const cancellation = await cancelHotelBooking(id, expectedRefundCents);
      setCanRetryRefund(false);
      setResult(cancellation);
      onCancelled(cancellation);
    } catch (failure) {
      // 409 can mean the refund moved while the traveller was reading: show the new amount instead of the server text.
      if (failure instanceof ApiError && failure.statusCode === 409 && expectedRefundCents !== undefined) {
        const fresh = await preview.mutate().catch(() => undefined);
        if (fresh && fresh.refundCents !== expectedRefundCents) {
          setAmountChanged(true);
          throw failure;
        }
      }
      const formatted = cancellationError(failure);
      setActionError(formatted.error);
      setCanRetryRefund(formatted.canRetryRefund);
      if (formatted.canRetryRefund) onCancellationPendingRefund();
      // The amount changed since the dialog opened: show the new one before asking again.
      if (failure instanceof ApiError && failure.statusCode === 409) void preview.mutate();
      throw failure;
    } finally {
      setIsSubmitting(false);
    }
  }

  async function requestCancellation() {
    if (!preview.data) return;
    const percent = refundPercent(preview.data);
    try {
      await confirm({
        title: t('cancelThisReservation'),
        message: (
          <p>
            {t('theApplicableTierRefundsPercentOf', { percent, amount: formatMoney(preview.data.refundCents, preview.data.currency), amount2: formatMoney(preview.data.nonRefundableCents, preview.data.currency) })}
          </p>
        ),
        confirmLabel: t('cancelReservation'),
        cancelLabel: t('keepReservation'),
        destructive: true,
        onConfirm: () => submitCancellation(preview.data?.refundCents),
      });
    } catch {
      // submitCancellation shows the failure inline.
    }
  }

  async function retryRefund() {
    try {
      await submitCancellation();
    } catch {
      // submitCancellation shows the failure inline.
    }
  }

  if (bookingStatus !== 'CONFIRMED' && !result && !canRetryRefund) return null;

  if (result) {
    return (
      <Alert variant="success" title={t('reservationCancelled')}>
        <p><StatusBadge status={result.booking.status} /> {t('theRoomsHaveBeenReleased')}</p>
        {result.refund ? (
          <p>
            {t('refundAmount', { amount: formatMoney(result.refund.amountCents, result.refund.currency) })}{' '}
            <StatusBadge status={result.refund.status} />
          </p>
        ) : (
          <p>{t('noRefundAppliesUnderTheHotels')}</p>
        )}
      </Alert>
    );
  }

  return (
    <section className={`card ${styles.detailsSection}`} aria-labelledby="cancellation-heading">
      <h2 id="cancellation-heading">{t('cancelReservation')}</h2>
      {preview.isLoading ? (
        <p role="status"><Spinner size="sm" label={t('loadingRefundPreview2')} /> {t('loadingRefundPreview')}</p>
      ) : null}
      {amountChanged && preview.data ? (
        <Alert variant="info" title={t('refundAmountUpdated')}>
          {t('theRefundChangedWhileYouWere')}
        </Alert>
      ) : null}
      {previewError ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadTheRefundPreview')}
          hint={previewError.hint}
          onRetry={previewError.retryable ? () => void preview.mutate() : undefined}
        >
          {previewError.message}
        </Alert>
      ) : null}
      {actionError && (canRetryRefund || !preview.data) ? (
        <Alert
          variant="error"
          title={canRetryRefund ? t('refundNeedsAnotherAttempt') : undefined}
          hint={actionError.hint}
          onRetry={actionError.retryable && !isSubmitting ? (canRetryRefund ? () => void retryRefund() : () => void requestCancellation()) : undefined}
          retryLabel={canRetryRefund ? t('retryRefund') : t('tryAgain')}
        >
          {actionError.message}
        </Alert>
      ) : null}
      {canRetryRefund && isSubmitting ? (
        <p role="status"><Spinner size="sm" label={t('retryingRefund2')} /> {t('retryingRefund')}</p>
      ) : null}
      {preview.data ? (
        <>
          <p>
            {t('appliedCancellationTierDataRefundBased', { data: refundPercent(preview.data), daysBeforeCheckIn: p(daysBeforeCheckIn(preview.data.daysBeforeCheckIn)) })}
          </p>
          <dl className={styles.summary}>
            <div>
              <dt>{t('reservationTotal')}</dt>
              <dd>{formatMoney(preview.data.totalCents, preview.data.currency)}</dd>
            </div>
            <div>
              <dt>{t('estimatedRefund')}</dt>
              <dd><strong>{formatMoney(preview.data.refundCents, preview.data.currency)}</strong></dd>
            </div>
            <div>
              <dt>{t('nonRefundableAmount')}</dt>
              <dd>{formatMoney(preview.data.nonRefundableCents, preview.data.currency)}</dd>
            </div>
          </dl>
          {actionError && !canRetryRefund ? (
            <Alert
              variant="error"
              hint={actionError.hint}
              onRetry={actionError.retryable ? () => void requestCancellation() : undefined}
            >
              {actionError.message}
            </Alert>
          ) : null}
          {bookingStatus === 'CONFIRMED' && !canRetryRefund ? (
            <button type="button" className={`btn btn-danger ${styles.cancellationAction}`} onClick={() => void requestCancellation()}>
              {t('cancelReservation')}
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

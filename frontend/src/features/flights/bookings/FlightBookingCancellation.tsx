'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import useSWR from 'swr';
import {
  cancelFlightBooking,
  flightBookingCancellationKey,
  previewFlightBookingCancellation,
  type FlightBookingCancellation as FlightBookingCancellationResponse,
} from '@/api/flightBookings';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { Spinner } from '@/components/Spinner';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiError } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import { formatMoney } from '@/lib/formatMoney';
import styles from './flight-bookings.module.css';

type CancelText = ReturnType<typeof useTranslations<'flightCancel'>>;

/**
 * Final test C13: whole days only ("9 days", not "9.6 days"). Rounded down, because a tier needs at least that
 * many days; under one day reads "less than a day". The text is in en.json (flightCancel).
 */
function cancellationReason(preview: FlightBookingCancellationResponse, t: CancelText): string {
  const days = t('days', { days: Math.max(0, Math.floor(preview.daysBefore)) });
  if (!preview.appliedTier) return t('noTier', { days });
  const threshold = t('days', { days: Math.max(0, Math.floor(preview.appliedTier.daysBeforeThreshold)) });
  return t('tier', { threshold, percent: preview.refundPercent, days });
}

function refundFailure(): FriendlyError {
  return {
    message: 'Your booking was cancelled and its seats were released, but the refund could not be issued.',
    hint: 'Retry to complete the refund. The original amount will be used.',
    fieldErrors: {},
    retryable: true,
    status: 503,
  };
}

export function FlightBookingCancellation({
  id,
  bookingStatus,
  roundTrip = false,
  onCancelled,
  onCancellationPendingRefund,
  refundDueCents,
}: {
  id: string;
  bookingStatus: FlightBookingCancellationResponse['status'];
  roundTrip?: boolean;
  onCancelled: (result: FlightBookingCancellationResponse) => void;
  onCancellationPendingRefund: () => void;
  /** Set when the loaded booking is cancelled and its refund was never issued. */
  refundDueCents?: number;
}) {
  const toFriendlyError = useFriendlyError();
  const tx = useTranslations('flightBookingCancellation');
  const due = (refundDueCents ?? 0) > 0 ? (refundDueCents as number) : null;
  const t = useTranslations('flightCancel');
  const confirm = useConfirm();
  const [result, setResult] = useState<FlightBookingCancellationResponse | null>(null);
  const [actionError, setActionError] = useState<FriendlyError | null>(due === null ? null : refundFailure());
  const [amountChanged, setAmountChanged] = useState(false);
  const [previewInvalidated, setPreviewInvalidated] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [canRetryRefund, setCanRetryRefund] = useState(due !== null);
  const [retryAmountCents, setRetryAmountCents] = useState<number | null>(due);
  const [previewRefreshError, setPreviewRefreshError] = useState<FriendlyError | null>(null);
  const canPreview = bookingStatus === 'CONFIRMED' && !result && !canRetryRefund;
  const preview = useSWR<FlightBookingCancellationResponse, ApiError>(
    canPreview ? flightBookingCancellationKey(id) : null,
    () => previewFlightBookingCancellation(id),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const previewData = previewInvalidated ? undefined : preview.data;
  const previewError = previewRefreshError ?? (preview.error ? toFriendlyError(preview.error) : null);

  async function refreshPreview(): Promise<void> {
    setPreviewInvalidated(true);
    setPreviewRefreshError(null);
    try {
      const currentPreview = await previewFlightBookingCancellation(id);
      await preview.mutate(currentPreview, { revalidate: false });
      setPreviewInvalidated(false);
      setAmountChanged(true);
    } catch (failure) {
      setPreviewRefreshError(toFriendlyError(failure));
    }
  }

  async function submitCancellation(expectedRefundAmountCents: number, refundRetry = false): Promise<void> {
    setActionError(null);
    setIsSubmitting(true);
    try {
      const cancellation = await cancelFlightBooking(id, expectedRefundAmountCents);
      if (!cancellation.cancelled) throw new Error('The flight booking was not cancelled.');
      setCanRetryRefund(false);
      setRetryAmountCents(null);
      setResult(cancellation);
      onCancelled(cancellation);
    } catch (failure) {
      if (failure instanceof ApiError && failure.statusCode === 409) {
        setCanRetryRefund(false);
        setRetryAmountCents(null);
        if (refundRetry) {
          setActionError(toFriendlyError(failure));
        } else {
          await refreshPreview();
        }
      } else if (failure instanceof ApiError && failure.statusCode === 503) {
        setCanRetryRefund(true);
        setRetryAmountCents(expectedRefundAmountCents);
        setActionError(refundFailure());
        onCancellationPendingRefund();
      } else {
        const friendly = toFriendlyError(failure);
        setActionError(friendly);
        if (refundRetry && !friendly.retryable) {
          setCanRetryRefund(false);
          setRetryAmountCents(null);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function requestCancellation(): Promise<void> {
    if (!previewData || isSubmitting) return;
    const previewedAmount = previewData.refundAmountCents;
    await confirm({
      title: tx('cancelThisFlightBooking'),
      message: (
        <p>
          {tx('previewdataYouWillReceiveAmountAnd', { previewData: cancellationReason(previewData, t), amount: formatMoney(previewedAmount, previewData.currency), amount2: formatMoney(previewData.totalCents - previewedAmount, previewData.currency), value: roundTrip ? `${tx('cancellingARoundTripCancelsBoth')} ` : '' })}
        </p>
      ),
      confirmLabel: tx('cancelFlightBooking'),
      cancelLabel: tx('keepBooking'),
      destructive: true,
      onConfirm: () => submitCancellation(previewedAmount),
    });
  }

  async function retryRefund(): Promise<void> {
    if (retryAmountCents === null || isSubmitting) return;
    await submitCancellation(retryAmountCents, true);
  }

  if (bookingStatus !== 'CONFIRMED' && !result && !canRetryRefund && !actionError) return null;

  if (result) {
    return (
      <Alert variant="success" title={tx('flightBookingCancelled')}>
        <p><StatusBadge status={result.status} /> {tx('allBookedFlightSeatsHaveBeen')}</p>
        {result.refund ? (
          <p>
            {tx('refundAmount', { amount: formatMoney(result.refund.amountCents, result.refund.currency) })}{' '}
            <StatusBadge status={result.refund.status} />
          </p>
        ) : (
          <p>{tx('noRefundAppliesUnderTheAirlines')}</p>
        )}
      </Alert>
    );
  }

  return (
    <section className={`card ${styles.bookingCard}`} aria-labelledby="cancellation-heading">
      <h2 id="cancellation-heading">{tx('cancelFlightBooking')}</h2>
      {preview.isLoading || isSubmitting ? (
        <p role="status">
          <Spinner size="sm" label={canRetryRefund ? tx('retryingFlightRefund') : tx('loadingFlightRefundPreview')} />{' '}
          {canRetryRefund ? tx('retryingRefund') : preview.isLoading ? tx('loadingRefundPreview') : tx('cancellingFlightBooking')}
        </p>
      ) : null}
      {amountChanged && !previewInvalidated && previewData ? (
        <Alert variant="info" title={tx('refundAmountUpdated')}>
          {tx('theRefundChangedWhileYouWere')}
        </Alert>
      ) : null}
      {previewError ? (
        <Alert
          variant="error"
          title={canRetryRefund ? tx('refundNeedsAnotherAttempt') : tx('weCouldntLoadTheRefundPreview')}
          hint={previewError.hint}
          onRetry={previewError.retryable && !isSubmitting
            ? canRetryRefund
              ? () => void retryRefund()
              : previewRefreshError
                ? () => void refreshPreview()
                : () => void preview.mutate()
            : undefined}
          retryLabel={canRetryRefund ? tx('retryRefund') : tx('tryAgain')}
        >
          {previewError.message}
        </Alert>
      ) : null}
      {actionError && !canRetryRefund ? (
        <Alert
          variant="error"
          hint={actionError.hint}
          onRetry={actionError.retryable && !isSubmitting ? () => void requestCancellation() : undefined}
        >
          {actionError.message}
        </Alert>
      ) : null}
      {canRetryRefund && actionError ? (
        <Alert
          variant="error"
          title={tx('refundNeedsAnotherAttempt')}
          hint={actionError.hint}
          onRetry={!isSubmitting ? () => void retryRefund() : undefined}
          retryLabel={tx('retryRefund')}
        >
          {actionError.message}
        </Alert>
      ) : null}
      {previewData && canPreview ? (
        <>
          <p>{cancellationReason(previewData, t)}</p>
          <dl className={styles.amounts}>
            <div>
              <dt>{tx('bookingTotal')}</dt>
              <dd>{formatMoney(previewData.totalCents, previewData.currency)}</dd>
            </div>
            <div>
              <dt>{tx('estimatedRefund')}</dt>
              <dd><strong>{formatMoney(previewData.refundAmountCents, previewData.currency)}</strong></dd>
            </div>
            <div>
              <dt>{tx('nonRefundableAmount')}</dt>
              <dd>{formatMoney(previewData.totalCents - previewData.refundAmountCents, previewData.currency)}</dd>
            </div>
          </dl>
          <button
            type="button"
            className={`btn btn-danger ${styles.cancellationAction}`}
            onClick={() => void requestCancellation()}
            disabled={isSubmitting}
          >
            {tx('cancelFlightBooking')}
          </button>
        </>
      ) : null}
    </section>
  );
}

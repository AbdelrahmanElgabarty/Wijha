'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  findFlightBookingInPages,
  type FlightBookingCancellation,
  flightBookingKey,
  listFlightBookings,
  type FlightBookingDetails as FlightBookingSummary,
  type FlightBookingListItem,
} from '@/api/flightBookings';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { BookingPayment } from '@/components/BookingPayment';
import { Countdown } from '@/components/Countdown';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiError, isNotFoundError } from '@/lib/api';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { FlightETicketDownload } from './FlightETicketDownload';
import { FlightBookingItinerary } from './FlightBookingItinerary';
import { FlightBookingSeatSelection } from './FlightBookingSeatSelection';
import { FlightBookingCancellation as FlightBookingCancellationPanel } from './FlightBookingCancellation';
import { FlightChangePanel } from './FlightChangePanel';
import styles from './flight-bookings.module.css';

type ClosedBookingLookup = { status: 'idle' | 'loading' | 'missing' } |
  { status: 'found'; booking: FlightBookingListItem } |
  { status: 'error'; error: unknown };

function isSummary(booking: FlightBookingSummary | FlightBookingListItem): booking is FlightBookingSummary {
  return 'holdExpiresAt' in booking;
}

function isConflict(error: unknown): error is ApiError {
  return error instanceof ApiError && error.statusCode === 409;
}

export interface FlightBookingDetailsProps {
  id: string;
  initialBooking?: FlightBookingSummary | FlightBookingListItem;
}

export function FlightBookingDetails({ id, initialBooking }: FlightBookingDetailsProps) {
  const toFriendlyError = useFriendlyError();
  const p = usePhrase();
  const t = useTranslations('flightBookingDetails');
  const initialClosed = initialBooking && !isSummary(initialBooking) ? initialBooking : undefined;
  const initialSummary = initialBooking && isSummary(initialBooking) ? initialBooking : undefined;
  const [closedLookup, setClosedLookup] = useState<ClosedBookingLookup>({ status: 'idle' });
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [expiredHold, setExpiredHold] = useState<string | null>(null);
  const [cancellationStatus, setCancellationStatus] = useState<'CANCELLED' | null>(null);
  const [cancellationResult, setCancellationResult] = useState<FlightBookingCancellation | null>(null);
  const detail = useApi<FlightBookingSummary>(
    initialClosed ? null : flightBookingKey(id),
    {
      ...(initialSummary ? { fallbackData: initialSummary, revalidateOnMount: false } : {}),
      refreshInterval: (latest) => {
        if (latest?.status !== 'PENDING_PAYMENT' || !latest.holdExpiresAt) return 0;
        const remaining = Date.parse(latest.holdExpiresAt) - Date.now();
        return Number.isFinite(remaining) && remaining > 0 ? Math.min(5000, remaining) : 0;
      },
    },
  );

  useEffect(() => {
    if (initialClosed || !isConflict(detail.error)) return;
    let active = true;
    void findFlightBookingInPages(id, (page) => listFlightBookings({ page, limit: 50 }))
      .then((booking) => {
        if (active) setClosedLookup(booking ? { status: 'found', booking } : { status: 'missing' });
      })
      .catch((error: unknown) => {
        if (active) setClosedLookup({ status: 'error', error });
      });
    return () => {
      active = false;
    };
  }, [detail.error, id, initialClosed, lookupAttempt]);

  const booking = initialClosed ?? (isConflict(detail.error) ? undefined : detail.data);
  const closedBooking = initialClosed ?? (closedLookup.status === 'found' ? closedLookup.booking : undefined);
  const showingBooking = closedBooking ?? booking;
  const lookupPending = isConflict(detail.error) && (closedLookup.status === 'idle' || closedLookup.status === 'loading');
  const error = closedLookup.status === 'error' ? closedLookup.error : detail.error;
  const friendly = error ? toFriendlyError(error) : null;
  const isMissing = detail.error instanceof ApiError && isNotFoundError(detail.error);
  const baggageFeeCents = showingBooking
    ? 'baggageFeeCents' in showingBooking
      ? showingBooking.baggageFeeCents
      : showingBooking.segments.reduce((total, segment) => total + segment.baggageFeeCents, 0)
    : 0;
  const hasSummary = Boolean(showingBooking && isSummary(showingBooking));
  const summaryForSeatSelection = showingBooking && isSummary(showingBooking) ? showingBooking : undefined;
  const holdExpiresAt = showingBooking && isSummary(showingBooking) ? showingBooking.holdExpiresAt : null;
  const hasOpenHold = Boolean(
    showingBooking?.status === 'PENDING_PAYMENT' &&
    holdExpiresAt &&
    Number.isFinite(Date.parse(holdExpiresAt)) &&
    expiredHold !== holdExpiresAt,
  );
  const status = cancellationStatus ?? showingBooking?.status;
  const refund = cancellationResult
    ? cancellationResult.refund
    : showingBooking && 'refund' in showingBooking
      ? showingBooking.refund
      : undefined;

  function onCancelled(result: FlightBookingCancellation) {
    setCancellationStatus(result.status === 'CANCELLED' ? 'CANCELLED' : null);
    setCancellationResult(result);
    void detail.mutate(
      (current) => current
        ? { ...current, status: result.status, holdExpiresAt: null, refund: result.refund ?? null }
        : current,
      { revalidate: false },
    );
  }

  function onCancellationPendingRefund() {
    setCancellationStatus('CANCELLED');
    void detail.mutate(
      (current) => current ? { ...current, status: 'CANCELLED', holdExpiresAt: null } : current,
      { revalidate: false },
    );
  }

  return (
    <>
      <PageHeader
        title={t('flightBookingDetails')}
        description={t('reviewTheItineraryPassengersPaymentStatus')}
        action={<Link className="btn" href="/bookings/flights">{t('backToMyBookings')}</Link>}
      />

      {!showingBooking && (detail.isLoading || lookupPending) ? (
        <div aria-busy="true" aria-label={t('flightBookingDetails')}>
          <Skeleton lines={5} />
          <Skeleton lines={4} />
        </div>
      ) : null}

      {!showingBooking && isMissing ? (
        <EmptyState
          title={t('flightBookingNotFound')}
          description={t('itMayHaveBeenRemovedOr')}
          action={{ label: t('backToMyBookings'), href: '/bookings/flights' }}
        />
      ) : null}

      {!showingBooking && closedLookup.status === 'missing' ? (
        <EmptyState
          title={t('flightBookingNotFound')}
          description={t('itMayHaveBeenRemovedOr')}
          action={{ label: t('backToMyBookings'), href: '/bookings/flights' }}
        />
      ) : null}

      {!showingBooking && friendly && !lookupPending && !isMissing && closedLookup.status !== 'missing' ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadThisFlightBooking')}
          hint={friendly.hint}
          onRetry={closedLookup.status === 'error'
            ? () => setLookupAttempt((attempt) => attempt + 1)
            : friendly.retryable
              ? () => void detail.mutate()
              : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {showingBooking && detail.error && !isConflict(detail.error) ? (
        <Alert
          variant="warning"
          title={t('bookingDetailsMayBeOutOf')}
          hint={toFriendlyError(detail.error).hint}
          onRetry={() => void detail.mutate()}
        >
          {t('weCouldntRefreshTheCurrentBooking')}
        </Alert>
      ) : null}

      {showingBooking ? (
        <div className={styles.list}>
          <section className={`card ${styles.bookingCard}`} aria-labelledby="booking-status-title">
            <div className={styles.bookingHeader}>
              <h2 id="booking-status-title">{t('bookingStatus')}</h2>
              <StatusBadge status={status ?? showingBooking.status} />
            </div>
            <p>
              {t('reference')} <strong>{showingBooking.bookingReference ?? (status === 'PENDING_PAYMENT' ? t('availableAfterPayment') : t('notAvailable'))}</strong>
            </p>

            {status === 'PENDING_PAYMENT' ? (
              hasOpenHold ? (
                <Alert variant="info" title={p('Waiting for payment')}>
                  <BookingPayment
                    type="flight"
                    bookingId={id}
                    holdExpiresAt={holdExpiresAt!}
                    amountLabel={formatMoney(showingBooking.totalCents, showingBooking.currency)}
                    onRefresh={() => void detail.mutate()}
                    onExpire={() => setExpiredHold(holdExpiresAt)}
                  />
                </Alert>
              ) : (
                <Alert variant="warning" title={t('paymentTimeHasRunOut')}>
                  {holdExpiresAt ? (
                    <>
                      <p>{t('weAreCheckingWhetherTheBooking')}</p>
                      <p>
                        <Countdown
                          expiresAt={holdExpiresAt}
                          onExpire={() => {
                            setExpiredHold(holdExpiresAt);
                            void detail.mutate();
                          }}
                        />
                      </p>
                    </>
                  ) : t('thePaymentDeadlineIsUnavailableSo')}
                  <button className="btn btn-sm" type="button" onClick={() => void detail.mutate()}>{t('refreshStatus')}</button>
                </Alert>
              )
            ) : null}

            {status === 'CONFIRMED' ? (
              <Alert variant="success" title={t('yourFlightBookingIsConfirmed')}>
                {showingBooking.bookingReference
                  ? t('yourBookingReferenceIsBookingreference', { bookingReference: showingBooking.bookingReference })
                  : t('thisOlderConfirmedBookingHasNo')}
              </Alert>
            ) : null}

            {status === 'EXPIRED' ? (
              <Alert variant="warning" title={t('notPaidNoLongerHeld')}>
                {t('thisBookingWasNotPaidThe')}
              </Alert>
            ) : null}

            {status === 'CANCELLED' ? (
              <Alert variant="warning" title={t('thisBookingWasCancelled')}>
                {t('theBookingIsCancelledAndIs')}
              </Alert>
            ) : null}

            {status === 'COMPLETED' ? (
              <Alert variant="info" title={t('thisTripIsComplete')}>
                {t('theFlightBookingHasBeenCompleted')}
              </Alert>
            ) : null}

            {status === 'CONFIRMED' && showingBooking.bookingReference ? (
              <div className={styles.actions}>
                <FlightETicketDownload id={id} bookingReference={showingBooking.bookingReference} />
              </div>
            ) : null}
          </section>

          <FlightBookingCancellationPanel
            id={id}
            bookingStatus={status ?? showingBooking.status}
            roundTrip={showingBooking.segments.length > 1}
            refundDueCents={'refundDueCents' in showingBooking ? showingBooking.refundDueCents : undefined}
            onCancelled={onCancelled}
            onCancellationPendingRefund={onCancellationPendingRefund}
          />

          <section className={`card ${styles.bookingCard}`} aria-labelledby="itinerary-title">
            <h2 id="itinerary-title">{t('itinerary')}</h2>
            <FlightBookingItinerary segments={showingBooking.segments} currency={showingBooking.currency} />
          </section>

          {status === 'CONFIRMED' && summaryForSeatSelection ? (
            <FlightChangePanel
              id={id}
              booking={summaryForSeatSelection}
              onChanged={(updated) => void detail.mutate(updated, { revalidate: true })}
            />
          ) : null}

          {status === 'CONFIRMED' && summaryForSeatSelection ? (
            <FlightBookingSeatSelection
              // After a flight change (FLT-27) the seat map starts again for the new flight.
              key={summaryForSeatSelection.segments.map((segment) => segment.flightId).join()}
              id={id}
              segments={summaryForSeatSelection.segments}
              passengers={summaryForSeatSelection.passengers}
              seatSelections={summaryForSeatSelection.seatSelections ?? []}
              onSelectionUpdated={(seatSelections) => {
                void detail.mutate(
                  (current) => current ? { ...current, seatSelections } : current,
                  { revalidate: false },
                );
              }}
            />
          ) : null}

          <section className={`card ${styles.bookingCard}`} aria-labelledby="passengers-title">
            <h2 id="passengers-title">{t('passengers')}</h2>
            {showingBooking.passengers.length > 0 ? (
              <ul className={styles.passengers}>
                {showingBooking.passengers.map((passenger, index) => (
                  <li className={styles.passenger} key={`${passenger.fullName}:${index}`}>
                    <h3>{passenger.fullName}</h3>
                    <p>{p(passenger.passengerType.toLowerCase())}</p>
                    {summaryForSeatSelection?.seatSelections
                      ?.filter((selection) => selection.passengerIndex === index)
                      .map((selection) => {
                        const selectedSegment = summaryForSeatSelection.segments.find(
                          (segment) => segment.flightId === selection.flightId,
                        );
                        return (
                          <p className={styles.seatAssignment} key={selection.flightId}>
                            {t('valueSelectNoneSeatOtherSeat', { value: selectedSegment?.flight.flightNumber ?? 'none', seat: selection.seat })}
                          </p>
                        );
                      })}
                    <p>
                      {passenger.extraBags.length
                        ? t('extrabagcountExtraExtrabagcountValue', { extraBagCount: passenger.extraBags.length, value: passenger.extraBags.map((bag) => t('weightkgKg', { weightKg: bag.weightKg })).join(', ') })
                        : t('noExtraBags')}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>{t('passengerDetailsAreUnavailableForThis')}</p>
            )}
          </section>

          <section className={`card ${styles.bookingCard}`} aria-labelledby="amounts-title">
            <h2 id="amounts-title">{t('amounts')}</h2>
            <dl className={styles.amounts}>
              <div>
                <dt>{t('extraBaggage')}</dt>
                <dd>{formatMoney(baggageFeeCents, showingBooking.currency)}</dd>
              </div>
              <div className={styles.total}>
                <dt>{t('total')}</dt>
                <dd>{formatMoney(showingBooking.totalCents, showingBooking.currency)}</dd>
              </div>
            </dl>
            {refund ? (
              <p>
                {t('refund')} <StatusBadge status={refund.status} /> {formatMoney(refund.amountCents, refund.currency)}
              </p>
            ) : null}
            {showingBooking.status === 'CONFIRMED' && !refund && hasSummary ? (
              <p className={styles.muted}>{t('noRefundHasBeenRecordedFor')}</p>
            ) : null}
            {'fareChanges' in showingBooking && showingBooking.fareChanges?.length ? (
              <div>
                <h3>{t('flightChanges')}</h3>
                <ul aria-label={t('fareDifferencesFromFlightChanges')}>
                  {showingBooking.fareChanges.map((change) => (
                    <li key={`${change.kind}-${change.createdAt}`}>
                      {t('valueAmountFareDifferenceOnDate', { value: change.kind === 'PAYMENT' ? t('paid') : t('refunded'), amount: formatMoney(change.amountCents, change.currency), date: formatInZone(change.createdAt, 'UTC', { showZone: true }) })}
                      {change.refundStatus ? <> <StatusBadge status={change.refundStatus} /></> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </>
  );
}

'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useApi } from '@/api/useApi';
import {
  hotelBookingDetailsKey,
  type HotelBookingDetails,
  type HotelCancellationResult,
} from '@/api/hotelBookings';
import { usePollBooking } from '@/api/usePollBooking';
import { Alert } from '@/components/Alert';
import { BookingPayment } from '@/components/BookingPayment';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { StatusBadge } from '@/components/StatusBadge';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { reviewOfBooking } from '@/api/hotelReviews';
import { HotelReservationCancellation } from './HotelReservationCancellation';
import { HotelStayReview } from './review/HotelStayReview';
import { roomTitle } from './hotelDetails';
import styles from './hotel-reservations.module.css';

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return count === 1 ? singular : pluralForm;
}

export function HotelReservationDetails({
  id,
  initialBooking,
}: {
  id: string;
  initialBooking?: HotelBookingDetails;
}) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelReservationDetails');
  const key = hotelBookingDetailsKey(id);
  const detail = useApi<HotelBookingDetails>(
    key,
    initialBooking ? { fallbackData: initialBooking } : undefined,
  );
  const polled = usePollBooking('hotel', id);
  const booking = detail.data;
  const polledStatus =
    polled.phase === 'expired' && polled.booking?.status === 'PENDING_PAYMENT'
      ? 'EXPIRED'
      : polled.booking?.status;
  const currentStatus =
    polled.phase === 'unavailable'
      ? booking?.status === 'PENDING_PAYMENT'
        ? undefined
        : booking?.status
      : polledStatus ?? booking?.status;
  const bookingReference = polled.booking?.bookingReference ?? booking?.bookingReference;
  const holdExpiresAt = polled.booking?.holdExpiresAt ?? booking?.holdExpiresAt;
  const canPay = currentStatus === 'PENDING_PAYMENT' && polled.phase !== 'unavailable';
  const friendly = detail.error ? toFriendlyError(detail.error) : null;

  function onCancelled(result: HotelCancellationResult) {
    void detail.mutate(
      (current) =>
        current
          ? {
              ...current,
              status: result.booking.status,
              group: 'CANCELLED',
              holdExpiresAt: null,
              bookingReference: result.booking.bookingReference,
              refund: result.refund
                ? { status: result.refund.status, amountCents: result.refund.amountCents }
                : null,
            }
          : current,
      { revalidate: false },
    );
  }

  function onCancellationPendingRefund() {
    void detail.mutate(
      (current) =>
        current
          ? {
              ...current,
              status: 'CANCELLED',
              group: 'CANCELLED',
              holdExpiresAt: null,
            }
          : current,
      { revalidate: false },
    );
  }

  if (!booking && detail.isLoading) {
    return (
      <div className={`page ${styles.page}`} aria-busy="true">
        <PageHeader title={t('hotelReservation')} description={t('loadingYourReservationDetails')} />
        <p role="status">
          <Spinner size="sm" label={t('loadingReservationDetails')} /> {t('loadingReservation')}
        </p>
        <section className={`card ${styles.reservationCard}`}>
          <Skeleton lines={6} />
        </section>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className={`page ${styles.page}`}>
        <PageHeader title={t('hotelReservation')} description={t('yourReservationDetailsCouldNotBe')} />
        <Alert
          variant="error"
          title={t('weCouldntLoadThisReservation')}
          hint={friendly?.hint}
          onRetry={() => void detail.mutate()}
        >
          {friendly?.message ?? t('theReservationDetailsAreUnavailableRight')}
        </Alert>
        <Link href="/bookings/hotels">{t('backToHotelReservations')}</Link>
      </div>
    );
  }


  return (
    <div className={`page ${styles.page}`}>
      <PageHeader
        title={booking.hotel.name}
        description={t('reservationDetailsBookingreference', { bookingReference: booking.bookingReference ?? t('idId', { id: booking.id }) })}
        action={<Link className="btn" href="/bookings/hotels">{t('allHotelReservations')}</Link>}
      />

      {friendly && polled.phase !== 'unavailable' ? (
        <Alert
          variant="error"
          title={t('reservationStatusMayBeOutOf')}
          hint={friendly.hint}
          onRetry={polled.refresh}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {canPay ? (
        <Alert
          variant={polled.phase === 'timeout' ? 'warning' : 'info'}
          title={polled.phase === 'timeout' ? t('stillWaitingForConfirmation') : t('paymentIsPending')}
          hint={polled.phase === 'timeout' ? t('refreshToCheckTheLatestReservation') : undefined}
          onRetry={polled.phase === 'timeout' ? polled.refresh : undefined}
          retryLabel={t('refreshStatus')}
        >
          <p>
            <StatusBadge status={currentStatus} /> {t('completePaymentBeforeTheRoomHold')}
          </p>
          {holdExpiresAt ? (
            <BookingPayment
              type="hotel"
              bookingId={id}
              holdExpiresAt={holdExpiresAt}
              amountLabel={formatMoney(booking.totalCents, booking.currency)}
              onRefresh={() => {
                polled.refresh();
                void detail.mutate();
              }}
            />
          ) : (
            <p>{t('thePaymentHoldExpiryIsUnavailable')}</p>
          )}
        </Alert>
      ) : null}

      {currentStatus === 'CONFIRMED' || currentStatus === 'COMPLETED' ? (
        <Alert variant="success" title={t('yourHotelReservationIsConfirmed')}>
          <p>
            <StatusBadge status={currentStatus} /> {t('bookingReference')}{' '}
            <strong>{bookingReference ?? '—'}</strong>
          </p>
          <p>{t('yourConfirmationIsAlsoAvailableIn')}</p>
        </Alert>
      ) : null}

      {currentStatus === 'EXPIRED' ? (
        <Alert variant="warning" title={t('notPaidNoLongerHeld')}>
          <p>
            <StatusBadge status={currentStatus} /> {t('thisReservationWasNotPaidThe')}
          </p>
        </Alert>
      ) : null}

      {currentStatus === 'CANCELLED' ? (
        <Alert variant="warning" title={t('thisReservationWasCancelled')}>
          <p><StatusBadge status={currentStatus} /></p>
        </Alert>
      ) : null}

      <HotelReservationCancellation
        id={id}
        bookingStatus={booking.status}
        refundDueCents={booking.refundDueCents}
        onCancelled={onCancelled}
        onCancellationPendingRefund={onCancellationPendingRefund}
      />

      {polled.phase === 'unavailable' ? (
        <Alert variant="warning" title={t('reservationStatusIsUnavailable')}>
          {t('theReservationIsNoLongerOpen')}
        </Alert>
      ) : null}

      <div className={styles.details}>
        <section className={`card ${styles.detailsSection}`} aria-labelledby="stay-heading">
          <h2 id="stay-heading">{t('stay')}</h2>
          <dl className={styles.summary}>
            <div>
              <dt>{t('checkIn')}</dt>
              <dd><time dateTime={booking.checkIn}>{formatInZone(booking.checkIn, 'UTC', { dateOnly: true })}</time></dd>
            </div>
            <div>
              <dt>{t('checkOut')}</dt>
              <dd><time dateTime={booking.checkOut}>{formatInZone(booking.checkOut, 'UTC', { dateOnly: true })}</time></dd>
            </div>
            <div>
              <dt>{t('length')}</dt>
              <dd>{p(`${booking.nights} ${plural(booking.nights, 'night')}`)}</dd>
            </div>
            <div>
              <dt>{t('status')}</dt>
              <dd><StatusBadge status={currentStatus} /></dd>
            </div>
          </dl>
          <div>
            <h3>{booking.hotel.name}</h3>
            {booking.hotel.address ? <p>{booking.hotel.address}</p> : null}
            {booking.hotel.checkInTime ? <p>{t('hotelCheckInTimeCheckintime', { checkInTime: booking.hotel.checkInTime })}</p> : null}
            {booking.hotel.checkOutTime ? <p>{t('hotelCheckOutTimeCheckouttime', { checkOutTime: booking.hotel.checkOutTime })}</p> : null}
          </div>
        </section>

        <section className={`card ${styles.detailsSection}`} aria-labelledby="rooms-heading">
          <h2 id="rooms-heading">{t('roomsAndGuests')}</h2>
          <p>
            {t('adultsAdultsChildrenChildrenTotal', { adults: booking.guests.adults, children: booking.guests.children })}
          </p>
          <ul className={styles.roomList}>
            {booking.rooms.map((room) => (
              <li className={styles.room} key={room.roomId}>
                <p className={styles.roomName}>{roomTitle(room)}</p>
                <p className={styles.roomPrice}>{formatMoney(room.totalCents, booking.currency)}</p>
                <p className={styles.roomInfo}>
                  {t('adultsAdultsChildrenChildrenCapacityMaxoccupancy', { adults: room.adults, children: room.children, maxOccupancy: room.maxOccupancy })}
                </p>
                <p className={styles.roomInfo}>
                  {t('amountPerNight', { amount: formatMoney(room.pricePerNightCents, booking.currency) })}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className={`card ${styles.detailsSection}`} aria-labelledby="total-heading">
          <h2 id="total-heading">{t('payment')}</h2>
          <dl className={styles.summary}>
            <div>
              <dt>{t('total')}</dt>
              <dd><strong>{formatMoney(booking.totalCents, booking.currency)}</strong></dd>
            </div>
            <div>
              <dt>{t('created')}</dt>
              <dd><time dateTime={booking.createdAt}>{formatInZone(booking.createdAt, 'UTC', { showZone: true })}</time></dd>
            </div>
          </dl>
          {booking.refund ? (
            <div className={styles.refund}>
              <StatusBadge status={booking.refund.status} />
              <span>{t('refundAmountAmount', { amount: formatMoney(booking.refund.amountCents, booking.currency) })}</span>
            </div>
          ) : null}
        </section>

        {booking.status === 'COMPLETED' ? (
          <HotelStayReview bookingId={id} initialReview={reviewOfBooking(booking)} onChanged={() => void detail.mutate()} />
        ) : null}

        <div className={styles.detailLinks}>
          <Link href="/bookings/hotels">{t('backToHotelReservations')}</Link>
        </div>
      </div>
    </div>
  );
}

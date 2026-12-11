'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { usePaginated } from '@/api/usePaginated';
import { hotelBookingsEndpoint, type HotelBooking, type HotelBookingGroup } from '@/api/hotelBookings';
import { Alert } from '@/components/Alert';
import { Countdown } from '@/components/Countdown';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { StatusBadge } from '@/components/StatusBadge';
import { formatMoney } from '@/lib/formatMoney';
import { roomTitle } from './hotelDetails';
import styles from './hotel-reservations.module.css';

const GROUPS: Array<{ value: HotelBookingGroup; label: string; emptyTitle: string; emptyDescription: string }> = [
  {
    value: 'UPCOMING',
    label: 'Upcoming',
    emptyTitle: 'No upcoming hotel reservations',
    emptyDescription: 'Reservations awaiting payment and your future stays will appear here.',
  },
  {
    value: 'PAST',
    label: 'Past',
    emptyTitle: 'No past hotel reservations',
    emptyDescription: 'Completed and previous stays will appear here.',
  },
  {
    value: 'CANCELLED',
    label: 'Cancelled',
    emptyTitle: 'No cancelled hotel reservations',
    emptyDescription: 'Cancelled and expired reservations will appear here.',
  },
];

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return count === 1 ? singular : pluralForm;
}

function guestSummary(booking: HotelBooking): string {
  const { adults, children } = booking.guests;
  return `${adults} ${plural(adults, 'adult')}, ${children} ${plural(children, 'child', 'children')}`;
}

function ReservationCard({
  booking,
  onHoldExpire,
}: {
  booking: HotelBooking;
  onHoldExpire: () => void;
}) {
  const p = usePhrase();
  const t = useTranslations('hotelReservationsList');
  const checkoutHref = `/bookings/hotels/${encodeURIComponent(booking.id)}`;

  return (
    <article className={`card ${styles.reservationCard}`}>
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.hotelName}>{booking.hotel.name}</h2>
          <p className={styles.muted}>
            {booking.bookingReference
              ? t('referenceBookingreference', { bookingReference: booking.bookingReference })
              : t('referenceWillBeAssignedAfterPayment')}
          </p>
        </div>
        <StatusBadge status={booking.status} />
      </div>

      <dl className={styles.summary}>
        <div>
          <dt>{t('stay')}</dt>
          <dd>
            <time dateTime={booking.checkIn}>{booking.checkIn}</time>
            {' – '}
            <time dateTime={booking.checkOut}>{booking.checkOut}</time>
            {' · '}
            {p(`${booking.nights} ${plural(booking.nights, 'night')}`)}
          </dd>
        </div>
        <div>
          <dt>{t('guests')}</dt>
          <dd>{p(guestSummary(booking))}</dd>
        </div>
        <div>
          <dt>{t('rooms')}</dt>
          <dd>
            {booking.rooms.map((room) => roomTitle(room)).join(', ')}
          </dd>
        </div>
        <div>
          <dt>{t('total')}</dt>
          <dd>{formatMoney(booking.totalCents, booking.currency)}</dd>
        </div>
      </dl>

      {booking.status === 'PENDING_PAYMENT' ? (
        <div className={styles.pendingPayment}>
          {booking.holdExpiresAt ? (
            <Countdown expiresAt={booking.holdExpiresAt} onExpire={onHoldExpire} />
          ) : (
            <p className={styles.muted}>{t('paymentHoldExpiryIsUnavailable')}</p>
          )}
          <Link className="btn btn-primary" href={checkoutHref}>
            {p('Pay now')}
          </Link>
        </div>
      ) : null}

      <p className={styles.cardAction}>
        <Link href={`/bookings/hotels/${encodeURIComponent(booking.id)}`}>
          {t('viewReservationDetails')}
        </Link>
      </p>
    </article>
  );
}

export function HotelReservationsList() {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelReservationsList');
  const [group, setGroup] = useState<HotelBookingGroup>('UPCOMING');
  const list = usePaginated<HotelBooking>(hotelBookingsEndpoint, { group });
  const friendly = list.error ? toFriendlyError(list.error) : null;
  const activeGroup = GROUPS.find((item) => item.value === group) ?? GROUPS[0];

  return (
    <div className={`page ${styles.page}`}>
      <PageHeader
        title={t('myHotelReservations')}
        description={t('reviewUpcomingStaysPastTripsAnd')}
      />

      <nav className={styles.groupTabs} aria-label={t('reservationGroups')}>
        {GROUPS.map((item) => (
          <button
            key={item.value}
            type="button"
            className="btn"
            aria-pressed={group === item.value}
            onClick={() => setGroup(item.value)}
          >
            {p(item.label)}
          </button>
        ))}
      </nav>

      {friendly && !list.data ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadYourReservations')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => void list.revalidate() : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {!list.data && list.isLoading ? (
        <section className={styles.reservationList} aria-busy="true" aria-label={t('labelReservations', { label: p(activeGroup.label) })}>
          <p role="status">
            <Spinner size="sm" label={t('loadingReservations2')} /> {t('loadingReservations')}
          </p>
          {[0, 1, 2].map((item) => (
            <div className={`card ${styles.reservationCard}`} key={item}>
              <Skeleton lines={4} />
            </div>
          ))}
        </section>
      ) : null}

      {list.data && list.data.total === 0 ? (
        <EmptyState
          icon="🏨"
          title={activeGroup.emptyTitle}
          description={activeGroup.emptyDescription}
          action={{ label: t('searchHotels'), href: '/hotels' }}
        />
      ) : null}

      {list.data && list.data.total > 0 ? (
        <>
          {friendly ? (
            <Alert
              variant="error"
              title={t('yourReservationsMayBeOutOf')}
              hint={friendly.hint}
              onRetry={friendly.retryable ? () => void list.revalidate() : undefined}
            >
              {friendly.message}
            </Alert>
          ) : null}
          <section className={styles.reservationList} aria-busy={list.isValidating} aria-label={t('labelReservations', { label: p(activeGroup.label) })}>
            {list.items.map((booking) => (
              <ReservationCard key={booking.id} booking={booking} onHoldExpire={() => void list.revalidate()} />
            ))}
            {list.isValidating && !list.isLoading ? (
              <p role="status">
                <Spinner size="sm" label={t('updatingReservations2')} /> {t('updatingReservations')}
              </p>
            ) : null}
          </section>
          {list.data.totalPages > 1 ? (
            <Pagination {...list.data} page={list.page} onPageChange={list.setPage} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

'use client';

import { Phrase, usePhrase } from '@/i18n/phrases';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { hotelReservationsEndpoint, type HotelReservation } from '@/api/hotels';
import { usePaginated } from '@/api/usePaginated';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/AuthProvider';
import { formatCalendarDate } from '@/features/itineraries/format';
import { formatMoney } from '@/lib/formatMoney';
import styles from './hotelModerator.module.css';

type ReservationStatus = HotelReservation['status'];
type StatusFilter = ReservationStatus | '';

const STATUSES: { value: ReservationStatus; label: string }[] = [
  { value: 'PENDING_PAYMENT', label: 'Awaiting payment' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

function isReservationStatus(value: string): value is ReservationStatus {
  return STATUSES.some((option) => option.value === value);
}

const columns: TableColumn<HotelReservation>[] = [
  {
    id: 'reference',
    header: 'Reference',
    cell: (reservation) => <strong>{reservation.bookingReference ?? <Phrase>Pending payment</Phrase>}</strong>,
  },
  { id: 'guest', header: 'Guest', cell: (reservation) => reservation.guest.name },
  {
    id: 'dates',
    header: 'Stay dates',
    cell: (reservation) => (
      <div>
        <div><span className="field-hint"><Phrase>Check-in</Phrase>: </span><time dateTime={reservation.checkIn}>{formatCalendarDate(reservation.checkIn)}</time></div>
        <div><span className="field-hint"><Phrase>Check-out</Phrase>: </span><time dateTime={reservation.checkOut}>{formatCalendarDate(reservation.checkOut)}</time></div>
      </div>
    ),
  },
  {
    id: 'amount',
    header: 'Amount',
    cell: (reservation) => (
      <span>{formatMoney(reservation.totalCents, reservation.currency)} <span className="field-hint">{reservation.currency}</span></span>
    ),
  },
  { id: 'status', header: 'Status', cell: (reservation) => <StatusBadge status={reservation.status} /> },
];

export function HotelReservationsClient() {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelReservationsClient');
  const { user, loading } = useAuth();
  const hotelId = user?.role === 'HOTEL_MODERATOR' ? user.hotelId ?? null : null;
  const [status, setStatus] = useState<StatusFilter>('');
  const filterId = useId();
  const list = usePaginated<HotelReservation>(
    hotelId ? hotelReservationsEndpoint(hotelId) : null,
    status ? { status } : {},
  );
  const friendly = list.error ? toFriendlyError(list.error) : null;
  const statusError = friendly?.fieldErrors.status;

  if (loading && !hotelId) {
    return <p role="status" aria-busy="true">{t('loadingYourHotelReservations')}</p>;
  }

  if (!hotelId) {
    return (
      <>
        <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('reservations') }]} />
        <PageHeader title={t('reservations')} description={t('reviewGuestStaysAtYourHotel')} />
        <div className="alert alert-error" role="alert">
          {t('yourModeratorAccountIsNotLinked')}
        </div>
      </>
    );
  }

  const filtered = status !== '';

  return (
    <>
      <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('reservations') }]} />
      <PageHeader title={t('reservations')} description={t('reviewGuestStaysAndReservationStatus')} />

      <section className={styles.card} aria-labelledby="reservation-filters-title">
        <h2 id="reservation-filters-title">{t('filterReservations')}</h2>
        <div className="field">
          <label className="field-label" htmlFor={filterId}>{t('reservationStatus')}</label>
          <select
            id={filterId}
            className="field-input"
            value={status}
            aria-invalid={statusError ? true : undefined}
            aria-describedby={statusError ? `${filterId}-error` : undefined}
            onChange={(event) => setStatus(isReservationStatus(event.target.value) ? event.target.value : '')}
          >
            <option value="">{t('allStatuses')}</option>
            {STATUSES.map(({ value, label }) => <option key={value} value={value}>{p(label)}</option>)}
          </select>
          {statusError ? <span className="field-error" id={`${filterId}-error`}>{statusError}</span> : null}
        </div>
      </section>

      <section className={styles.card} aria-label={t('hotelReservations')}>
        {list.isValidating && !list.isLoading && !list.error ? (
          <p className="field-hint" role="status">{t('updatingReservations')}</p>
        ) : null}
        <DataTable
          caption={t('hotelReservations')}
          columns={columns}
          rows={list.items}
          rowKey={(reservation) => reservation.id}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={friendly?.retryable ? () => void list.revalidate() : undefined}
          emptyTitle={filtered ? t('noReservationsMatchThisStatus') : t('noReservationsFound')}
        />
        {!list.error && list.data && list.data.total > 0 ? (
          <Pagination {...list.data} onPageChange={list.setPage} />
        ) : null}
      </section>
    </>
  );
}

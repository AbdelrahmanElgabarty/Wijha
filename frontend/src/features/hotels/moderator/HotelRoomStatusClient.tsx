'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { hotelRoomStatusEndpoint, type HotelRoomStatusDay, type HotelRoomStatusItem } from '@/api/hotels';
import { usePaginated } from '@/api/usePaginated';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { Pagination } from '@/components/Pagination';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { StatusBadge } from '@/components/StatusBadge';
import { TextField } from '@/components/TextField';
import { useAuth } from '@/components/AuthProvider';
import { formatCalendarDate } from '@/features/itineraries/format';
import styles from './hotelModerator.module.css';

const MAX_RANGE_DAYS = 62;
const DAY_MS = 24 * 60 * 60 * 1000;

type DateRange = { from: string; to: string };
type DateErrors = Partial<Record<keyof DateRange, string>>;
type BlockedReason = NonNullable<HotelRoomStatusDay['blockedReason']>;

const BLOCKED_REASON_LABELS: Record<BlockedReason, string> = {
  ROOM_DEACTIVATED: 'Room is inactive',
  BLOCKED_RANGE: 'Blocked by the hotel',
  NOT_OFFERED: 'Not offered for this date',
};

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function dateOffset(value: string, days: number): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function defaultRange(): DateRange {
  const from = new Date().toISOString().slice(0, 10);
  return { from, to: dateOffset(from, 6) };
}

function validateRange({ from, to }: DateRange): DateErrors {
  const errors: DateErrors = {};
  if (!isCalendarDate(from)) errors.from = 'Choose a valid start date.';
  if (!isCalendarDate(to)) errors.to = 'Choose a valid end date.';
  if (errors.from || errors.to) return errors;
  if (to < from) {
    errors.to = 'The end date must be on or after the start date.';
    return errors;
  }
  const days = (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS + 1;
  if (days > MAX_RANGE_DAYS) errors.to = `Choose a range of ${MAX_RANGE_DAYS} days or fewer.`;
  return errors;
}

function StatusDay({ day }: { day: HotelRoomStatusDay }) {
  const p = usePhrase();
  const t = useTranslations('hotelRoomStatusClient');
  return (
    <li className={styles.statusDay}>
      <div className={styles.statusDayHeader}>
        <time dateTime={day.date}>{formatCalendarDate(day.date)}</time>
        <StatusBadge status={day.status} />
      </div>
      {day.status === 'BOOKED' && day.reservation ? (
        <div className={styles.statusDayDetails}>
          <StatusBadge status={day.reservation.status} />
          {day.reservation.reference ? (
            <p>{t('reservationReference')} <code>{day.reservation.reference}</code></p>
          ) : (
            <p>{t('paymentHoldTheReservationReferenceIs')}</p>
          )}
          <p>
            {t('stayDateDate2', { date: formatCalendarDate(day.reservation.checkIn), date2: formatCalendarDate(day.reservation.checkOut) })}
          </p>
        </div>
      ) : null}
      {day.status === 'BLOCKED' && day.blockedReason ? (
        <p className={styles.statusDayDetails}>{p(BLOCKED_REASON_LABELS[day.blockedReason])}</p>
      ) : null}
    </li>
  );
}

function RoomStatusCard({ room }: { room: HotelRoomStatusItem }) {
  const t = useTranslations('hotelRoomStatusClient');
  return (
    <article className={styles.statusRoom}>
      <div className={styles.statusRoomHeader}>
        <h2>{t('roomName', { name: room.name })}</h2>
        <p>{room.type}</p>
        {!room.isActive ? <StatusBadge status="ROOM_DEACTIVATED" /> : null}
      </div>
      <ul className={styles.statusDayGrid} aria-label={t('roomNameDateStatuses', { name: room.name })}>
        {room.days.map((day) => <StatusDay key={day.date} day={day} />)}
      </ul>
    </article>
  );
}

export function HotelRoomStatusClient() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelRoomStatusClient');
  const { user, loading: authLoading } = useAuth();
  const hotelId = user?.role === 'HOTEL_MODERATOR' ? user.hotelId ?? null : null;
  const [initialRange] = useState(defaultRange);
  const [draftRange, setDraftRange] = useState(initialRange);
  const [appliedRange, setAppliedRange] = useState(initialRange);
  const [dateErrors, setDateErrors] = useState<DateErrors>({});
  const list = usePaginated<HotelRoomStatusItem>(
    hotelId ? hotelRoomStatusEndpoint(hotelId) : null,
    appliedRange,
  );
  const friendly = list.error ? toFriendlyError(list.error) : null;

  function applyDateRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validateRange(draftRange);
    setDateErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setAppliedRange(draftRange);
    list.setPage(1);
  }

  function updateDate(field: keyof DateRange, value: string) {
    setDraftRange((current) => ({ ...current, [field]: value }));
    setDateErrors((current) => ({ ...current, [field]: undefined }));
  }

  return (
    <>
      <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('availability') }]} />
      <PageHeader title={t('roomAvailability')} description={t('seeEachRoomsStatusForEvery')} />
      {authLoading && !hotelId ? (
        <div role="status" aria-busy="true">
          <Spinner size="sm" label={t('loadingHotelModeratorAccount')} /> {t('loadingYourHotel')}
        </div>
      ) : !hotelId ? (
        <Alert variant="error">{t('yourModeratorAccountIsNotLinked')}</Alert>
      ) : (
        <>
          <form className={styles.statusDateForm} onSubmit={applyDateRange} noValidate>
            <TextField
              label={t('from')}
              type="date"
              required
              value={draftRange.from}
              error={dateErrors.from ?? friendly?.fieldErrors.from}
              onChange={(event) => updateDate('from', event.target.value)}
            />
            <TextField
              label={t('to')}
              type="date"
              required
              hint={t('chooseAnInclusiveRangeOfUp', { MAX_RANGE_DAYS })}
              value={draftRange.to}
              error={dateErrors.to ?? friendly?.fieldErrors.to}
              onChange={(event) => updateDate('to', event.target.value)}
            />
            <button type="submit" className={`btn btn-primary ${styles.statusDateSubmit}`}>
              {t('showRoomStatus')}
            </button>
          </form>

          {friendly ? (
            <Alert
              variant="error"
              title={t('roomStatusesCouldNotBeLoaded')}
              hint={friendly.hint}
              onRetry={friendly.retryable ? () => void list.revalidate() : undefined}
            >
              {friendly.message}
            </Alert>
          ) : null}

          {list.isLoading && !list.data ? (
            <div role="status" aria-busy="true" className={styles.statusLoading}>
              <p><Spinner size="sm" label={t('loadingRoomStatuses2')} /> {t('loadingRoomStatuses')}</p>
              <Skeleton lines={4} />
            </div>
          ) : null}

          {list.data?.total === 0 ? (
            <EmptyState
              title={t('noRoomsToShow')}
              description={t('thereAreNoRoomsRegisteredFor')}
            />
          ) : null}

          {list.data && list.data.total > 0 ? (
            <>
              <p className={styles.statusRange}>
                {t('showingNightsFromDateThroughDate2', { date: formatCalendarDate(appliedRange.from), date2: formatCalendarDate(appliedRange.to) })}
              </p>
              <div className={styles.statusRoomList}>
                {list.items.map((room) => <RoomStatusCard key={room.roomId} room={room} />)}
              </div>
              {list.data.totalPages > 1 ? (
                <Pagination {...list.data} onPageChange={list.setPage} />
              ) : null}
            </>
          ) : null}
        </>
      )}
    </>
  );
}

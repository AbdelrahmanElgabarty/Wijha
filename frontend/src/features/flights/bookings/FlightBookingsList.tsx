'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import {
  flightBookingsListKey,
  type FlightBookingGroup,
  type FlightBookingListItem,
  type FlightBookingsPage,
} from '@/api/flightBookings';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { formatMoney } from '@/lib/formatMoney';
import { CABIN_LABELS } from '../searchParams';
import { FlightBookingItinerary } from './FlightBookingItinerary';
import styles from './flight-bookings.module.css';

const GROUPS: ReadonlyArray<{ value: FlightBookingGroup; label: string }> = [
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'PAST', label: 'Past' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export function flightBookingsHref(group: FlightBookingGroup, page = 1): string {
  const query = new URLSearchParams({ group });
  if (page > 1) query.set('page', String(page));
  return `/bookings/flights?${query.toString()}`;
}

function passengerSummary(item: FlightBookingListItem): string {
  const { adults, children, infants } = item.passengerCounts;
  const parts = [
    adults > 0 ? `${adults} adult${adults === 1 ? '' : 's'}` : '',
    children > 0 ? `${children} child${children === 1 ? '' : 'ren'}` : '',
    infants > 0 ? `${infants} infant${infants === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : `${item.passengers.length} passengers`;
}

export interface FlightBookingsListProps {
  group: FlightBookingGroup;
  page: number;
  initialData?: FlightBookingsPage;
}

export function FlightBookingsList({ group, page, initialData }: FlightBookingsListProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightBookingsList');
  const router = useRouter();
  const key = flightBookingsListKey({ group, page, limit: 10 });
  const request = useApi<FlightBookingsPage>(
    key,
    initialData ? { fallbackData: initialData, revalidateOnMount: false } : undefined,
  );
  const data = request.data;
  const friendly = request.error ? toFriendlyError(request.error) : null;
  const heading = p(GROUPS.find((item) => item.value === group)?.label ?? t('upcoming'));

  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(1, data.totalPages);
    if (page > lastPage) router.replace(flightBookingsHref(group, lastPage));
  }, [data, group, page, router]);

  return (
    <>
      <PageHeader
        title={t('myFlightBookings')}
        description={t('reviewYourUpcomingPastAndCancelled')}
        action={<Link className="btn" href="/flights">{t('searchFlights')}</Link>}
      />

      <nav className={styles.tabs} aria-label={t('flightBookingGroups')}>
        {GROUPS.map((item) => (
          <Link
            aria-current={item.value === group ? 'page' : undefined}
            className={`btn${item.value === group ? ` ${styles.activeTab}` : ''}`}
            href={flightBookingsHref(item.value)}
            key={item.value}
          >
            {p(item.label)}
          </Link>
        ))}
      </nav>

      {!data && request.isLoading ? (
        <div aria-busy="true" aria-label={t('flightBookings')}>
          <Skeleton lines={5} />
          <Skeleton lines={4} />
        </div>
      ) : null}

      {!data && friendly ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadYourFlightBookings')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => void request.mutate() : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {data && data.items.length === 0 ? (
        <EmptyState
          title={t('noHeadingFlightBookings', { heading: heading.toLowerCase() })}
          description={
            group === 'UPCOMING'
              ? t('whenYouBookAFlightIt')
              : group === 'PAST'
                ? t('completedAndDepartedBookingsWillAppear')
                : t('bookingsYouCancelWillAppearHere')
          }
          action={group === 'UPCOMING' ? { label: t('searchFlights'), href: '/flights' } : undefined}
        />
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <ul className={styles.list} aria-label={t('headingFlightBookings', { heading })}>
            {data.items.map((item) => (
              <li key={item.id}>
                <BookingCard item={item} />
              </li>
            ))}
          </ul>
          {data.totalPages > 1 ? (
            <nav className={styles.pagination} aria-label={t('flightBookingPages')}>
              {page > 1 ? <Link className="btn" href={flightBookingsHref(group, page - 1)} aria-label={t('previousPage')}>{t('previous')}</Link> : <span />}
              <span>{t('pagePageOfTotalpages', { page: data.page, totalPages: data.totalPages })}</span>
              {page < data.totalPages ? <Link className="btn" href={flightBookingsHref(group, page + 1)} aria-label={t('nextPage')}>{t('next')}</Link> : <span />}
            </nav>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function BookingCard({ item }: { item: FlightBookingListItem }) {
  const p = usePhrase();
  const t = useTranslations('flightBookingsList');
  const route = t('departureairportToArrivalairport', { departureAirport: item.flight.departureAirport, arrivalAirport: item.flight.arrivalAirport });
  const passengers = p(passengerSummary(item));

  return (
    <article className={`card ${styles.bookingCard}`}>
      <header className={styles.bookingHeader}>
        <div>
          <h2>{route}</h2>
          <p className={styles.route}>
            {item.flight.flightNumber}
            {item.segments.length > 1 ? t('segmentcountFlightSegments', { segmentCount: item.segments.length }) : ''}
          </p>
        </div>
        <StatusBadge status={item.status} />
      </header>

      <FlightBookingItinerary segments={item.segments} currency={item.currency} />

      <dl className={styles.summary}>
        <div>
          <dt>{t('bookingReference')}</dt>
          <dd>{item.bookingReference ?? (item.status === 'PENDING_PAYMENT' ? t('availableAfterPayment') : t('notAvailable'))}</dd>
        </div>
        <div>
          <dt>{t('passengers')}</dt>
          <dd>{passengers}</dd>
        </div>
        <div>
          <dt>{t('cabin')}</dt>
          <dd>{p(CABIN_LABELS[item.cabinClass])}</dd>
        </div>
        <div>
          <dt>{t('total')}</dt>
          <dd>{formatMoney(item.totalCents, item.currency)}</dd>
        </div>
      </dl>

      <div className={styles.actions}>
        <Link
          className="btn btn-primary"
          href={`/bookings/flights/${encodeURIComponent(item.id)}`}
          aria-label={t('viewBookingDetailsForFlightnumber', { flightNumber: item.flight.flightNumber })}
        >
          {t('viewDetails')}
        </Link>
      </div>
    </article>
  );
}
